// Procedural animation for the player's body (any body from body.js: it only uses the bone names).
// Every pose is a set of joint angles computed from a few continuous inputs, and poses are mixed by weights, so
// idle / walk / run / jump / fall / land / turn-in-place / sit / ride all blend into each other with no pops.
//
// Angles: rotation.x > 0 swings a hanging limb backwards (and leans the spine forwards); rotation.z > 0 lifts a left
// (+x) limb outwards. Phase: one full cycle (2 pi) = two steps; the left foot strikes at pi/2, the right at 3 pi/2.

const CH = ['hipsY', 'hipsX', 'hipsYaw', 'hipsZ', 'spineX', 'spineYaw', 'chestX', 'chestYaw', 'neckX', 'headX', 'headYaw',
  'thighLX', 'thighLZ', 'shinLX', 'footLX', 'thighRX', 'thighRZ', 'shinRX', 'footRX',
  'uArmLX', 'uArmLZ', 'fArmLX', 'uArmRX', 'uArmRZ', 'fArmRX', 'handLX', 'handRX', 'uArmLY', 'uArmRY', 'footLY', 'footRY'];
const NCH = CH.length, I = {};
CH.forEach((n, i) => { I[n] = i; });

export function createAnimator(bones) {
  const loco = new Float32Array(NCH), pose = new Float32Array(NCH), outv = new Float32Array(NCH);
  const st = {
    speed: 0, phase: 0, run: 0, move: 0, air: 0, vy: 0, land: 0, turn: 0, lean: 0, sit: 0, ride: 0, steer: 0, t: 0, look: 0, reach: 0,
    acc: 0,     // riding: smoothed forward acceleration of the vehicle (m/s^2)
    bar: 0,     // riding: handlebar angle (rad, + = turned left); the arms themselves are put on the grips by player.js (IK)
  };
  const B = bones;
  const HIP0 = B.hips.position.y;     // rest hip height of whatever body.js built (0.98 for the old placeholder, 0.667 for the toon crowd body)

  function locomotion(o) {
    const m = st.move, r = st.run, ph = st.phase, sL = Math.sin(ph), sR = -sL, cL = Math.cos(ph), cR = -cL;
    // stride amplitudes (walk -> run)
    const thA = (0.42 + 0.33 * r) * m, knee = (0.55 + 0.75 * r) * m, armA = (0.32 + 0.38 * r) * m;
    o.fill(0);
    o[I.hipsY] = (0.022 + 0.035 * r) * m * Math.cos(2 * ph) - 0.03 * r * m;
    o[I.hipsYaw] = 0.1 * sL * m;
    o[I.hipsZ] = 0.03 * Math.sin(2 * ph) * m * (1 - r);
    o[I.spineX] = 0.04 * m + 0.16 * r * m;
    o[I.chestYaw] = -0.14 * sL * m;
    o[I.headX] = -0.6 * (0.04 * m + 0.16 * r * m);
    const legs = (side, s, c) => {
      const tX = side === 'L' ? I.thighLX : I.thighRX, kX = side === 'L' ? I.shinLX : I.shinRX, fX = side === 'L' ? I.footLX : I.footRX;
      o[tX] = -thA * s - 0.06 * r * m;
      // knee: bent most mid-swing (leg moving forward: cos > 0), a little in stance
      o[kX] = knee * Math.pow(Math.max(0, c), 1.4) + 0.08 * m + 0.25 * r * m * Math.max(0, -s);
      o[fX] = -0.35 * (o[tX] + o[kX]) * 0.6 + 0.25 * m * Math.max(0, -s) * (s < 0 ? 1 : 0);
    };
    legs('L', sL, cL); legs('R', sR, cR);
    o[I.uArmLX] = armA * sL; o[I.uArmRX] = armA * sR;
    o[I.uArmLZ] = 0.09 + 0.06 * r; o[I.uArmRZ] = -0.09 - 0.06 * r;
    o[I.fArmLX] = -(0.12 + 1.1 * r * m) - 0.15 * m * Math.max(0, -sL); o[I.fArmRX] = -(0.12 + 1.1 * r * m) - 0.15 * m * Math.max(0, -sR);
    // idle: breathing and a slow weight shift
    const idle = 1 - m, b = Math.sin(st.t * 1.7);
    o[I.chestX] += 0.018 * b * idle; o[I.uArmLZ] += 0.01 * b * idle; o[I.uArmRZ] -= 0.01 * b * idle;
    o[I.hipsZ] += 0.02 * Math.sin(st.t * 0.45) * idle;
    // turning in place: small shuffling steps
    const tw = Math.min(1, Math.abs(st.turn) / 2.5) * idle;
    if (tw > 0.01) {
      const p2 = st.t * 9, s2 = Math.sin(p2);
      o[I.thighLX] += -0.18 * s2 * tw; o[I.thighRX] += 0.18 * s2 * tw;
      o[I.shinLX] += 0.35 * Math.max(0, Math.cos(p2)) * tw; o[I.shinRX] += 0.35 * Math.max(0, -Math.cos(p2)) * tw;
      o[I.hipsYaw] += -0.12 * Math.sign(st.turn) * tw;
    }
    // airborne: tuck going up, reach for the ground coming down
    const a = st.air;
    if (a > 0.001) {
      const up = st.vy > 0 ? 1 : Math.max(0, 1 + st.vy / 3);
      const mix = (k, v) => { o[k] = o[k] * (1 - a) + v * a; };
      mix(I.thighLX, -0.65 * up - 0.25 * (1 - up)); mix(I.shinLX, 1.0 * up + 0.35 * (1 - up));
      mix(I.thighRX, -0.15 * up + 0.1 * (1 - up)); mix(I.shinRX, 0.5 * up + 0.2 * (1 - up));
      mix(I.uArmLZ, 0.35 + 0.4 * (1 - up)); mix(I.uArmRZ, -0.35 - 0.4 * (1 - up));
      mix(I.uArmLX, -0.35 * up); mix(I.uArmRX, -0.2 * up);
      mix(I.fArmLX, -0.5); mix(I.fArmRX, -0.5);
      mix(I.spineX, 0.08); mix(I.hipsY, 0);
    }
    // landing: knees give
    const l = st.land;
    if (l > 0.001) {
      o[I.hipsY] -= 0.16 * l; o[I.thighLX] -= 0.55 * l; o[I.thighRX] -= 0.55 * l; o[I.shinLX] += 1.0 * l; o[I.shinRX] += 1.0 * l;
      o[I.footLX] -= 0.4 * l; o[I.footRX] -= 0.4 * l; o[I.spineX] += 0.25 * l; o[I.uArmLZ] += 0.2 * l; o[I.uArmRZ] -= 0.2 * l;
    }
    // lean into turns (applied to the spine; the root roll is done by the controller)
    o[I.spineYaw] = 0;
    o[I.hipsZ] += st.lean * 0.3;
  }

  // sitting (car, cart) and riding (scooter: standing on the deck, hands on the bar)
  function seated(o) {
    o.fill(0);
    const s = st.sit, r = st.ride, w = s + r || 1, ss = s / w, rr = r / w, st_ = st.steer;
    // riding a stand-up e-scooter: left foot forward and straight ahead, right foot ~0.37 m behind it on the deck and
    // turned out 34 deg, both near the deck's centre line (thighs drawn in), knees a little bent, soles flat on the
    // deck (the ankles undo the leg's pitch; the hips drop 4.6 cm so both soles sit at the root, which is on the deck:
    // checked by forward kinematics for this skeleton, within 6 mm). The legs never move while riding, so the feet stay
    // planted at any speed or lean; the upper body leans into acceleration and back when braking, and into turns.
    o[I.thighLX] = -1.45 * ss - 0.55 * rr; o[I.thighRX] = -1.45 * ss + 0.25 * rr;
    o[I.shinLX] = 1.4 * ss + 0.55 * rr; o[I.shinRX] = 1.4 * ss + 0.24 * rr;
    o[I.footLX] = 0.05 * ss; o[I.footRX] = 0.05 * ss - 0.49 * rr; o[I.footRY] = -0.6 * rr;
    o[I.thighLZ] = 0.06 * ss - 0.12 * rr; o[I.thighRZ] = -0.06 * ss + 0.12 * rr;
    // riding: the trunk leans 17 deg forward so the (short, toon) arms reach the bar with the elbows a little bent,
    // more under acceleration, less braking; shoulders and head turn with the bar
    const lean = Math.max(-0.1, Math.min(0.1, st.acc * 0.03));
    o[I.hipsY] = -0.046 * rr; o[I.spineX] = -0.06 * ss + (0.3 + lean) * rr;
    o[I.spineYaw] = 0.1 * st_ * ss + 0.5 * st.bar * rr; o[I.headYaw] = 0.12 * st_ * ss + 0.6 * st.bar * rr;
    o[I.uArmLX] = -0.95 * ss + (-0.8 + lean) * rr - 0.18 * st_; o[I.uArmRX] = -0.95 * ss + (-0.8 + lean) * rr + 0.18 * st_;
    o[I.uArmLZ] = 0.12 + 0.12 * rr; o[I.uArmRZ] = -0.12 - 0.12 * rr;
    o[I.fArmLX] = -0.55 * ss - 0.45 * rr; o[I.fArmRX] = -0.55 * ss - 0.45 * rr;
    o[I.uArmLY] = 0.15 * ss; o[I.uArmRY] = -0.15 * ss;
    o[I.headX] = -0.04;
    o[I.chestX] = 0.01 * Math.sin(st.t * 1.7);
  }

  function apply() {
    locomotion(loco);
    const w = Math.min(1, st.sit + st.ride);
    if (w > 0.001) { seated(pose); for (let i = 0; i < NCH; i++) outv[i] = loco[i] * (1 - w) + pose[i] * w; }
    else outv.set(loco);
    // reach (opening a door / grabbing the bar): the left arm forward
    if (st.reach > 0.001) { outv[I.uArmLX] += (-1.2 - outv[I.uArmLX]) * st.reach; outv[I.fArmLX] += (-0.3 - outv[I.fArmLX]) * st.reach; }
    const o = outv;
    B.hips.position.y = HIP0 + o[I.hipsY];
    B.root.position.y = (0.98 - HIP0) * Math.min(1, st.sit);   // seated in a car or cart: the seat heights were set for 0.98 m hips
    B.hips.rotation.set(o[I.hipsX], o[I.hipsYaw], o[I.hipsZ]);
    B.spine.rotation.set(o[I.spineX], o[I.spineYaw], 0);
    B.chest.rotation.set(o[I.chestX], o[I.chestYaw], 0);
    B.neck.rotation.set(o[I.neckX], 0, 0);
    B.head.rotation.set(o[I.headX], o[I.headYaw] + st.look, 0);
    B.thighL.rotation.set(o[I.thighLX], 0, o[I.thighLZ]); B.shinL.rotation.set(o[I.shinLX], 0, 0); B.footL.rotation.set(o[I.footLX], o[I.footLY], 0);
    B.thighR.rotation.set(o[I.thighRX], 0, o[I.thighRZ]); B.shinR.rotation.set(o[I.shinRX], 0, 0); B.footR.rotation.set(o[I.footRX], o[I.footRY], 0);
    B.upperArmL.rotation.set(o[I.uArmLX], o[I.uArmLY], o[I.uArmLZ]); B.foreArmL.rotation.set(o[I.fArmLX], 0, 0); B.handL.rotation.set(o[I.handLX], 0, 0);
    B.upperArmR.rotation.set(o[I.uArmRX], o[I.uArmRY], o[I.uArmRZ]); B.foreArmR.rotation.set(o[I.fArmRX], 0, 0); B.handR.rotation.set(o[I.handRX], 0, 0);
  }
  return { st, apply };
}
