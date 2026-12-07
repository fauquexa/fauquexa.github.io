// The vehicle the player drives: arcade physics (fixed step) and its drawing (the life module's own vehicle bodies and
// material, so no new shader; wheels drawn separately so they steer and spin).
//
// Frame: heading th, forward = (sin th, cos th); local +x = the vehicle's LEFT; pitch > 0 = nose down; roll > 0 = left
// side up (matrix = T * Ry(th) * Rx(pitch) * Rz(roll), as in life.js).

// types: 0 sedan 1 hatch 2 SUV 3 van 4 bus 5 road scooter 6 cart 7 shared scooter
const CAR = { cls: 'car', vmax: 12.5, boost: 16.7, accel: 4.2, boostAccel: 6.0, brake: 9.5, rev: 4.5, steer: 0.62, steerRef: 7, grip: 9, drift: 1.4,
  pitchK: 0.011, rollK: 0.02, maxStep: 0.42, camDist: 6.4, camH: 2.1, sound: 'gas', seat: [0.37, -0.45, 0.0], hideRider: true };
export const SPEC = [
  { ...CAR, name: 'sedan' },
  { ...CAR, name: 'hatchback', accel: 4.6 },
  { ...CAR, name: 'SUV', accel: 3.9, rollK: 0.026, camDist: 6.8, camH: 2.3 },
  { ...CAR, name: 'delivery van', vmax: 11, boost: 14.5, accel: 3.0, boostAccel: 4, rollK: 0.03, camDist: 8, camH: 2.8 },
  { ...CAR, name: 'bus', vmax: 10, boost: 13, accel: 1.9, boostAccel: 2.6, brake: 6.5, steer: 0.62, steerRef: 5, rollK: 0.03, pitchK: 0.006, camDist: 15.5, camH: 4.8, maxStep: 0.5 },
  { cls: 'scooter', name: 'e-scooter', vmax: 11.1, boost: 11.1, accel: 3.6, boostAccel: 3.6, brake: 6.5, rev: 0.9, steer: 0.8, steerRef: 1.6, grip: 14, drift: 3,
    pitchK: 0.006, rollK: 0, maxStep: 0.22, camDist: 3.6, camH: 1.95, sound: 'electric', seat: [0, 0.15, 0], ride: true },
  { cls: 'cart', name: 'accessibility cart', vmax: 4.17, boost: 4.17, accel: 1.6, boostAccel: 1.6, brake: 4, rev: 1.6, steer: 0.6, steerRef: 3, grip: 12, drift: 3,
    pitchK: 0.02, rollK: 0.03, maxStep: 0.3, camDist: 5.2, camH: 2.5, sound: 'electric', seat: [0.3, 0.04, 0.12] },
];
SPEC[7] = SPEC[5];
export const BODY_NAME = ['sedan', 'hatch', 'suv', 'van', 'bus', 'scooter', 'cart', 'scooter'];

export function createVehicleSim(col) {
  const S = {
    on: false, type: 0, spec: SPEC[0], hl: 2.3, hw: 0.9, wb: 2.8, track: 1.6, wr: 0.31, wheels: [],
    x: 0, y: 0, z: 0, th: 0, vx: 0, vz: 0, vy: 0, w: 0, steer: 0, spin: 0, pitch: 0, roll: 0, gp: 0, gr: 0,
    sp: 0, spv: 0, sr: 0, srv: 0, heave: 0, heavev: 0, vLong: 0, vLat: 0, aLong: 0, aLat: 0, slip: 0, brake: 0, air: false,
    impact: 0, contacts: 0, grounded: true,
    // previous step (interpolation)
    px: 0, py: 0, pz: 0, pth: 0, ppitch: 0, proll: 0, psteer: 0, pspin: 0,
  };
  const wy = new Float32Array(4);           // wheel ground heights: FL FR RL RR
  const axes = new Float32Array(8);
  function setup(type, life, x, y, z, th, pitch, roll, v) {
    const sp = SPEC[type], A = life.assets, L = A.LEN, HWs = A.HW;
    S.type = type; S.spec = sp; S.on = true;
    S.hl = type === 6 ? 1.375 : type === 7 ? 0.5 : L[type] * 0.5;
    S.hw = type === 6 ? 0.625 : type === 7 ? 0.2 : HWs[type];
    const wl = A.bodies.wheels[BODY_NAME[type]];
    S.wheels = wl;
    let zf = -1e9, zr = 1e9, xm = 0, r = 0.3;
    for (const w of wl) { zf = Math.max(zf, w[2]); zr = Math.min(zr, w[2]); xm = Math.max(xm, Math.abs(w[0])); r = w[3]; }
    S.wb = Math.max(0.6, zf - zr); S.zf = zf; S.zr = zr; S.track = Math.max(0.1, xm * 2); S.wr = r;
    S.x = x; S.y = y; S.z = z; S.th = th; S.gp = pitch; S.gr = roll;
    S.vx = Math.sin(th) * v; S.vz = Math.cos(th) * v; S.vy = 0; S.w = 0; S.steer = 0; S.spin = 0;
    S.sp = S.spv = S.sr = S.srv = S.heave = S.heavev = 0; S.pitch = pitch; S.roll = roll; S.air = false; S.slip = 0;
    for (let i = 0; i < 4; i++) wy[i] = y;
    snapPrev();
  }
  function snapPrev() { S.px = S.x; S.py = S.y; S.pz = S.z; S.pth = S.th; S.ppitch = S.pitch; S.proll = S.roll; S.psteer = S.steer; S.pspin = S.spin; }

  function groundAt(x, z, refY) {
    const g = col.ground(x, refY + 1.3, z, 6);
    return g;
  }
  // push out of walls along the hit normal; returns the strongest normal impact speed
  let hitN = 0, wPar = 0;
  function wallPush(ox, oy, oz, dx, dz, ext) {
    const t = col.cast(ox, oy, oz, dx, 0, dz, ext, 2);
    if (t >= ext) return;
    let nx = col.out.nx, nz = col.out.nz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const pen = ext - t;
    S.x += nx * pen; S.z += nz * pen;
    const vn = S.vx * nx + S.vz * nz;
    if (vn < 0) {
      S.vx -= 1.25 * vn * nx; S.vz -= 1.25 * vn * nz;
      S.vx *= 0.85; S.vz *= 0.85; S.w *= 0.6;
      if (-vn > hitN) hitN = -vn;
    }
  }
  // oriented-box overlap with the other vehicles (they do not move: the life cars are on rails)
  function vehiclePush(near, n) {
    const fx = Math.sin(S.th), fz = Math.cos(S.th);
    for (let k = 0; k < n; k++) {
      const o = k * 12;
      if (near[o] === 3) continue;                       // shared scooters: too small to matter
      const ox = near[o + 2], oz = near[o + 4], oth = near[o + 5], ohl = near[o + 6], ohw = near[o + 7];
      const dx = ox - S.x, dz = oz - S.z;
      if (dx * dx + dz * dz > (S.hl + ohl + 1) ** 2) continue;
      const gx = Math.sin(oth), gz = Math.cos(oth);
      // SAT on the 4 axes (forward and left of each box)
      let best = 1e9, bx = 0, bz = 0;
      axes[0] = fx; axes[1] = fz; axes[2] = fz; axes[3] = -fx; axes[4] = gx; axes[5] = gz; axes[6] = gz; axes[7] = -gx;
      let sep = false;
      for (let a = 0; a < 8; a += 2) {
        const ax = axes[a], az = axes[a + 1];
        const ra = S.hl * Math.abs(fx * ax + fz * az) + S.hw * Math.abs(fz * ax - fx * az);
        const rb = ohl * Math.abs(gx * ax + gz * az) + ohw * Math.abs(gz * ax - gx * az);
        const d = dx * ax + dz * az, ov = ra + rb - Math.abs(d);
        if (ov <= 0) { sep = true; break; }
        if (ov < best) { best = ov; const s = d > 0 ? -1 : 1; bx = ax * s; bz = az * s; }
      }
      if (sep) continue;
      S.x += bx * best; S.z += bz * best;
      const vn = S.vx * bx + S.vz * bz;
      if (vn < 0) { S.vx -= 1.3 * vn * bx; S.vz -= 1.3 * vn * bz; S.vx *= 0.8; S.vz *= 0.8; S.w *= 0.5; if (-vn > hitN) hitN = -vn; }
    }
  }

  // one fixed step. inp: { thr (-1..1), steer (-1..1, + = left), hand (0/1), boost (0/1) }
  function step(h, inp, near, nNear) {
    snapPrev();
    const sp = S.spec, fx = Math.sin(S.th), fz = Math.cos(S.th), lx = fz, lz = -fx;
    let vL = S.vx * fx + S.vz * fz, vT = S.vx * lx + S.vz * lz;
    const vmax = inp.boost ? sp.boost : sp.vmax, acc = inp.boost ? sp.boostAccel : sp.accel;
    let a = 0;
    S.brake = 0;
    if (!S.air) {
      if (inp.thr > 0) {
        if (vL < -0.3) { a = sp.brake; S.brake = 1; }
        else { const q = Math.max(0, vL) / vmax; a = acc * inp.thr * Math.max(0, 1 - q * q * q); if (vL > vmax) a = -1.5; }
      } else if (inp.thr < 0) {
        if (vL > 0.3) { a = -sp.brake; S.brake = 1; }
        else if (vL > -sp.rev) a = -acc * 0.7 * Math.min(1, (sp.rev + vL) / 1.0);
      } else {
        const drag = 0.55 + 0.012 * vL * vL;
        a = vL > 0 ? -Math.min(drag, vL / h) : vL < 0 ? Math.min(drag, -vL / h) : 0;
      }
      if (inp.hand) { const hb = 5.5; a += vL > 0 ? -Math.min(hb, vL / h) : Math.min(hb, -vL / h); S.brake = 1; }
      // slopes (held still when stopped with no input)
      if (inp.thr !== 0 || Math.abs(vL) > 0.4) a -= 9.81 * Math.sin(-S.gp) * 0.9;
    }
    vL += a * h;
    // steering: lighter (less lock) at speed, eased
    const lock = sp.steer / (1 + Math.abs(vL) / sp.steerRef);
    const target = inp.steer * lock, rate = inp.steer === 0 ? 3.5 : 2.4;
    S.steer += Math.max(-rate * h, Math.min(rate * h, target - S.steer));
    // yaw rate (bicycle model); the handbrake lets the tail step out (drift-lite)
    let wT = vL * Math.tan(S.steer) / S.wb;
    let grip = sp.grip;
    if (inp.hand && Math.abs(vL) > 4 && sp.cls === 'car') { wT *= 1.7; grip = sp.drift; }
    else if (sp.cls === 'car' && Math.abs(vL) > 10 && Math.abs(S.steer) > 0.1) grip = sp.grip * 0.55;   // a little slide at speed
    if (S.air) { wT = S.w; grip = 0.3; }
    S.w += (wT - S.w) * Math.min(1, h * (inp.hand ? 4 : 10));
    vT *= Math.exp(-grip * h);
    S.slip = Math.min(1, Math.abs(vT) / 4);
    const th0 = S.th;
    S.th += S.w * h;
    const nfx = Math.sin(S.th), nfz = Math.cos(S.th);
    S.vx = nfx * vL + nfz * vT; S.vz = nfz * vL - nfx * vT;
    S.aLong = (vL - S.vLong) / h; S.aLat = vL * S.w;
    S.vLong = vL; S.vLat = vT;
    S.x += S.vx * h; S.z += S.vz * h;
    S.spin += vL * h / S.wr;

    // collisions: walls and kerbs too high to drive up, then the other vehicles
    hitN = 0;
    const by = S.y + (sp.cls === 'scooter' ? 0.45 : sp.cls === 'cart' ? 0.5 : 0.55), by2 = S.y + (S.type === 4 ? 1.6 : sp.cls === 'scooter' ? 0.95 : 1.05);
    const cfx = nfx, cfz = nfz, clx = nfz, clz = -nfx;
    // the end you are driving towards every step (bumper and window height); the other end and the sides on
    // alternate steps (every 1/30 s), which keeps it to 6 rays a step
    const dir = S.vLong >= 0 ? 1 : -1, dfx = cfx * dir, dfz = cfz * dir;
    wallPush(S.x, by, S.z, dfx, dfz, S.hl); wallPush(S.x, by2, S.z, dfx, dfz, S.hl);
    wPar ^= 1;
    if (wPar) {
      wallPush(S.x, by, S.z, -dfx, -dfz, S.hl); wallPush(S.x, by2, S.z, -dfx, -dfz, S.hl);
      wallPush(S.x, by, S.z, clx, clz, S.hw); wallPush(S.x, by, S.z, -clx, -clz, S.hw);
    } else if (S.hl > 1) {
      const k = S.hl * 0.68;
      wallPush(S.x + cfx * k, by, S.z + cfz * k, clx, clz, S.hw); wallPush(S.x + cfx * k, by, S.z + cfz * k, -clx, -clz, S.hw);
      wallPush(S.x - cfx * k, by, S.z - cfz * k, clx, clz, S.hw); wallPush(S.x - cfx * k, by, S.z - cfz * k, -clx, -clz, S.hw);
    } else { wallPush(S.x, by, S.z, clx, clz, S.hw); wallPush(S.x, by, S.z, -clx, -clz, S.hw); }
    if (nNear) vehiclePush(near, nNear);

    // ground under the wheels -> height, ground pitch and roll; a rise beyond maxStep is a wall
    const hb = S.wb * 0.5, ht = S.track * 0.5, zc = (S.zf + S.zr) * 0.5;
    const fx2 = Math.sin(S.th), fz2 = Math.cos(S.th), lx2 = fz2, lz2 = -fx2;
    const cx = S.x + fx2 * zc, cz = S.z + fz2 * zc;
    const ref = S.y;
    let n = 0, sum = 0;
    for (let i = 0; i < 4; i++) {
      if (sp.cls === 'scooter' && (i === 1 || i === 3)) { wy[i] = wy[i - 1]; continue; }
      const a2 = i < 2 ? hb : -hb, b2 = (i & 1) ? -ht : ht;
      const g = groundAt(cx + fx2 * a2 + lx2 * b2, cz + fz2 * a2 + lz2 * b2, ref);
      if (g > -1e8) { wy[i] = g; } else wy[i] = ref;
    }
    for (let i = 0; i < 4; i++) { sum += wy[i]; n++; }
    let gy = sum / n;
    if (gy - S.y > sp.maxStep && !S.air) {
      // too high: undo this step's move and stop against it
      S.x -= S.vx * h; S.z -= S.vz * h; S.th = th0;
      const vv = Math.hypot(S.vx, S.vz); if (vv > hitN) hitN = vv;
      S.vx *= -0.15; S.vz *= -0.15; S.w = 0;
      gy = S.y;
    }
    const front = (wy[0] + wy[1]) * 0.5, rear = (wy[2] + wy[3]) * 0.5, left = (wy[0] + wy[2]) * 0.5, right = (wy[1] + wy[3]) * 0.5;
    const tgp = -Math.atan2(front - rear, S.wb), tgr = sp.cls === 'scooter' ? 0 : Math.atan2(left - right, S.track);
    if (S.y > gy + 0.06) {                      // airborne (off a kerb or ledge)
      S.air = true; S.vy -= 9.81 * h; S.y += S.vy * h;
      if (S.y <= gy) { S.heavev += S.vy * 0.5; if (S.vy < -3) hitN = Math.max(hitN, -S.vy * 0.5); S.y = gy; S.vy = 0; S.air = false; }
    } else {
      S.air = false;
      const up = gy - S.y;
      S.y = up > 0 ? S.y + up * Math.min(1, h * 30) : gy;
      if (up > 0.03) S.heavev += up * 3;
      S.vy = 0;
    }
    S.gp += (tgp - S.gp) * Math.min(1, h * 12);
    S.gr += (tgr - S.gr) * Math.min(1, h * 12);
    // suspension: body pitch from braking/acceleration, roll from cornering (a scooter rider leans in instead)
    const kS = 70, cS = 11;
    const pT = -Math.max(-8, Math.min(8, S.aLong)) * sp.pitchK;          // squat when accelerating, dive when braking
    S.spv += (kS * (pT - S.sp) - cS * S.spv) * h; S.sp += S.spv * h;
    if (sp.cls === 'scooter') {
      // the rider and scooter bank into the turn from the real lateral acceleration (speed x yaw rate), a third of the
      // balance angle, capped at 9 deg, eased in and out over ~0.25 s (no spring overshoot)
      const rT = -Math.max(-0.157, Math.min(0.157, Math.atan(S.aLat / 9.81) * 0.35));
      S.sr += (rT - S.sr) * (1 - Math.exp(-h / 0.25)); S.srv = 0;
    } else {
      const rT = Math.max(-8, Math.min(8, S.aLat)) * sp.rollK;
      S.srv += (kS * (rT - S.sr) - cS * S.srv) * h; S.sr += S.srv * h;
    }
    S.heavev += (-90 * S.heave - 12 * S.heavev) * h; S.heave += S.heavev * h; S.heave = Math.max(-0.08, Math.min(0.08, S.heave));
    S.pitch = S.gp + S.sp; S.roll = S.gr + S.sr;
    S.impact = hitN;
  }
  function speed() { return Math.hypot(S.vx, S.vz); }
  return { S, setup, step, speed };
}

// e-scooter steering: the stem, handlebar, bracket and light (everything of life/meshes.js's scooter in front of the
// deck, z > 0.37) turn with the front wheel about the raked stem axis; grips = where the fists close round the bar
// (bar centre y 1.06, z 0.49, ends at x +-0.25; fist centre 6 cm in from each end)
export const SCOOT = { pivot: [0, 0.12, 0.405], axis: [0, 0.93, 0.08], grip: [0.19, 1.06, 0.49], split: 0.37 };
const _ax = Math.hypot(SCOOT.axis[1], SCOOT.axis[2]);
// grip point (side +1 = rider's left, +x) in the scooter's own frame with the bar turned by `steer` (rad)
export function scooterGrip(side, steer, out) {
  const ay = SCOOT.axis[1] / _ax, az = SCOOT.axis[2] / _ax, px = side * SCOOT.grip[0], py = SCOOT.grip[1] - SCOOT.pivot[1], pz = SCOOT.grip[2] - SCOOT.pivot[2];
  // Rodrigues about (0, ay, az)
  const c = Math.cos(steer), s = Math.sin(steer), d = py * ay + pz * az;
  const cx = ay * pz - az * py;             // (axis x p).x ; (axis x p).y = az*px ; (axis x p).z = -ay*px
  out.x = px * c + cx * s;
  out.y = SCOOT.pivot[1] + py * c + az * px * s + ay * d * (1 - c);
  out.z = SCOOT.pivot[2] + pz * c - ay * px * s + az * d * (1 - c);
  return out;
}
function splitScooter(THREE, geo) {
  const pos = geo.attributes.position.array, idx = geo.index.array, keepA = [], keepB = [];
  for (let t = 0; t < idx.length; t += 3) {
    const front = pos[3 * idx[t] + 2] > SCOOT.split && pos[3 * idx[t + 1] + 2] > SCOOT.split && pos[3 * idx[t + 2] + 2] > SCOOT.split;
    (front ? keepB : keepA).push(idx[t], idx[t + 1], idx[t + 2]);
  }
  const mk = (ix) => { const g = new THREE.BufferGeometry(); for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]); g.setIndex(ix); return g; };
  return [mk(keepA), mk(keepB)];
}

// ---------------------------------------------------------------- drawing
export function createVehicleVisuals(THREE, life, parent) {
  const A = life.assets, meshes = {}, group = new THREE.Group();
  group.name = 'player_vehicle';
  const [scootBase, scootSteer] = splitScooter(THREE, A.bodies.scooter);
  const attrs = (geo, n) => {
    const p = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), s = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    p.setUsage(THREE.DynamicDrawUsage); s.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPaint', p); geo.setAttribute('aState', s);
    return { p, s };
  };
  for (const name of ['sedan', 'hatch', 'suv', 'van', 'bus', 'cart', 'scooter', 'scooterSteer']) {
    const geo = name === 'scooter' ? scootBase : name === 'scooterSteer' ? scootSteer : A.bodies[name], m = new THREE.InstancedMesh(geo, A.vmat, 1);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.count = 0;
    meshes[name] = { mesh: m, ...attrs(geo, 1) };
    group.add(m);
  }
  const wgeo = A.wheel, wm = new THREE.InstancedMesh(wgeo, A.vmat, 4);
  wm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); wm.frustumCulled = false; wm.receiveShadow = true; wm.count = 0;
  const wa = attrs(wgeo, 4);
  group.add(wm);
  parent.add(group);

  const mBody = new THREE.Matrix4(), mW = new THREE.Matrix4(), mT = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
  const v = new THREE.Vector3(), sc = new THREE.Vector3();
  let cur = null, steerRec = null;
  const mSt = new THREE.Matrix4(), mPv = new THREE.Matrix4(), axisV = new THREE.Vector3(SCOOT.axis[0], SCOOT.axis[1], SCOOT.axis[2]).normalize();
  const lin = (c) => (c / 255);
  function show(type, paint, acc) {
    for (const k in meshes) meshes[k].mesh.count = 0;
    wm.count = 0;
    if (type < 0) { cur = null; return; }
    cur = meshes[BODY_NAME[type]];
    cur.mesh.count = 1;
    cur.p.array[0] = lin((paint >> 16) & 255); cur.p.array[1] = lin((paint >> 8) & 255); cur.p.array[2] = lin(paint & 255); cur.p.needsUpdate = true;
    cur.s.array[1] = acc;
    steerRec = null;
    if (BODY_NAME[type] === 'scooter') {
      steerRec = meshes.scooterSteer; steerRec.mesh.count = 1;
      for (let i = 0; i < 3; i++) steerRec.p.array[i] = cur.p.array[i];
      steerRec.p.needsUpdate = true; steerRec.s.array[1] = acc;
    }
    wm.count = A.bodies.wheels[BODY_NAME[type]].length;
    for (let i = 0; i < 4; i++) { wa.s.array[4 * i + 1] = 4; wa.p.array[3 * i] = wa.p.array[3 * i + 1] = wa.p.array[3 * i + 2] = 0.05; }
    wa.p.needsUpdate = true;
  }
  // pose: body matrix from position/heading/pitch/roll; wheels steer (front) and spin
  function pose(type, x, y, z, th, pitch, roll, steer, spin, brake, lights) {
    if (!cur) return mBody;
    e.set(pitch, th, roll, 'YXZ'); q.setFromEuler(e);
    mBody.compose(v.set(x, y, z), q, sc.set(1, 1, 1));
    cur.mesh.instanceMatrix.array.set(mBody.elements, 0); cur.mesh.instanceMatrix.needsUpdate = true;
    cur.s.array[0] = brake; cur.s.array[2] = lights; cur.s.needsUpdate = true;
    if (steerRec) {
      // body * T(pivot) * R(stem axis, steer) * T(-pivot)
      mSt.makeRotationAxis(axisV, steer); mPv.makeTranslation(SCOOT.pivot[0], SCOOT.pivot[1], SCOOT.pivot[2]); mSt.premultiply(mPv);
      mPv.makeTranslation(-SCOOT.pivot[0], -SCOOT.pivot[1], -SCOOT.pivot[2]); mSt.multiply(mPv); mSt.premultiply(mBody);
      steerRec.mesh.instanceMatrix.array.set(mSt.elements, 0); steerRec.mesh.instanceMatrix.needsUpdate = true;
      steerRec.s.array[0] = brake; steerRec.s.array[2] = lights; steerRec.s.needsUpdate = true;
    }
    const wl = A.bodies.wheels[BODY_NAME[type]];
    let zf = -1e9; for (let i = 0; i < wl.length; i++) zf = Math.max(zf, wl[i][2]);
    for (let i = 0; i < wl.length && i < 4; i++) {
      const [wx, wy, wz, r, w] = wl[i];
      e.set(spin, wz >= zf - 0.01 ? steer : 0, 0, 'YXZ'); q.setFromEuler(e);
      mT.compose(v.set(wx, wy, wz), q, sc.set(w, r, r));
      mW.multiplyMatrices(mBody, mT);
      wm.instanceMatrix.array.set(mW.elements, 16 * i);
    }
    wm.instanceMatrix.needsUpdate = true;
    return mBody;
  }
  return { group, show, pose, meshes, wheels: wm };
}
