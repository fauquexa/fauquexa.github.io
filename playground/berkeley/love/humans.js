// Alain and Leslie: smooth low-poly "hero" people with real two-bone arms and legs. Every rigid piece is one merged mesh
// (body, head, 2 thighs, 2 shanks+shoes, 2 upper arms, 2 forearms+hands, Leslie's hair), ~1.7k triangles each.
// Root-local space: +Y up, +Z forward, metres, feet at y = 0 (root.scale makes Leslie a bit shorter).
import * as THREE from 'three';
import { Bake, Rig, clamp, lerp, smooth } from './geo.js';

const L1 = 0.43, L2 = 0.42;            // thigh, shank
const A1 = 0.33, A2 = 0.30;            // upper arm, forearm
const ANKLE = 0.07;                    // ankle joint above the sole
const SHOULDER_Y = 0.60;               // shoulder line above the hip joint
const DOWN = new THREE.Vector3(0, -1, 0);

export const ALAIN = {
  name: 'Alain', sc: 1.0, shW: 0.205, hipW: 0.095, chX: 0.185, chZ: 0.118, hipX: 0.168, hipZ: 0.115,
  skin: 0xf0cdb4, hair: 0xd8a266, top: 0x2b3a66, topLapel: 0x34457a, shirt: 0x1c2644, pants: 0x2a3350, shoes: 0x14151a, sole: 0x2a2a2e,
  armW: 1, legR: 1, headS: 1.28, glasses: true, hemR: 0.93,
};
export const LESLIE = {
  name: 'Leslie', sc: 0.925, shW: 0.168, hipW: 0.092, chX: 0.15, chZ: 0.10, hipX: 0.145, hipZ: 0.098,
  skin: 0xe9c4a3, hair: 0x15110f, top: 0xe9dfc9, topLapel: 0xddd2ba, shirt: 0xe9dfc9, pants: 0x3f6190, shoes: 0xf6f5f0, sole: 0xdedad0,
  armW: 0.88, legR: 0.92, headS: 1.26, longHair: true, hemR: 1.3,
};

export function buildHuman(mat, S) {
  const root = new THREE.Group(), rig = new Rig(root);
  const pelvis = rig.mk(); root.add(pelvis);
  const h = { S, root, pelvis, gait: 0, hips: [], knees: [], feet: [], shoulders: [], elbows: [], hands: [], armT: [new THREE.Vector3(), new THREE.Vector3()], pelvisY: L1 + L2 + ANKLE, headYaw: 0, headPitch: 0, swing: 0 };
  const mesh = (b, parent) => rig.add(b, parent);

  // ---- body: hips, torso, neck (pelvis-local, y = 0 at the hip joints)
  {
    const b = new Bake(), a = S.armW;
    b.sph(S.hipX, 0.15, S.hipZ, S.pants, [0, -0.03, 0], 12);                          // trousers around the hips
    // jacket / sweater torso, slightly tapered, wider at the shoulders
    b.cyl(S.chX, S.chX * S.hemR, -0.09, 0.57, S.top, [0, 0, 0], 14, { s: [1, 1, S.chZ / S.chX] });
    b.sph(S.shW + 0.005, 0.06, S.chZ - 0.005, S.top, [0, 0.535, 0], 14);                 // shoulder line (normal, not puffy)
    b.sph(S.chX * 0.97, 0.16, S.chZ * 1.02, S.top, [0, 0.43, 0.005], 12);                // chest
    if (S.longHair) {
      b.cyl(S.chX * S.hemR * 0.99, S.chX * S.hemR * 1.02, -0.125, -0.07, 0xd6cab0, [0, 0, 0], 14, { s: [1, 1, S.chZ / S.chX * 1.04] });   // ribbed sweater hem
      b.cyl(0.058, 0.062, 0.61, 0.665, 0xe2d8c0, [0, 0, 0], 10);                         // knit crew neck
    } else {
      b.add(new THREE.CylinderGeometry(0.0, 0.034, 0.26, 3), S.shirt, { p: [0, 0.46, S.chZ * 0.985], r: [0, 0, Math.PI], s: [1, 1, 0.25] });   // narrow V of dark shirt
      b.cyl(0.062, 0.066, 0.60, 0.65, S.shirt, [0, 0, 0.004], 10);                       // shirt collar
    }
    b.cyl(0.046, 0.05, 0.57, 0.68, S.skin, [0, 0, 0.004], 8);                             // neck
    h.body = mesh(b, pelvis);
  }

  // ---- head (a group at the top of the neck so it can turn)
  const head = rig.mk(); head.position.set(0, 0.665, 0.006); pelvis.add(head); h.head = head;
  {
    const b = new Bake(0.62), k = S.headS, cy = 0.095 * k;
    const sk = S.skin;
    b.sph(0.088 * k, 0.108 * k, 0.098 * k, sk, [0, cy, 0.008], 14);                       // skull + face
    b.sph(0.07 * k, 0.07 * k, 0.07 * k, sk, [0, cy - 0.052 * k, 0.025], 10);              // jaw / chin
    for (const sd of [-1, 1]) b.sph(0.014 * k, 0.026 * k, 0.014 * k, sk, [sd * 0.089 * k, cy - 0.004, 0.0], 6);   // ears
    const f = (b.face = new Bake()), fz = 0.088 * k;
    for (const sd of [-1, 1]) f.sph(0.0105 * k, 0.0185 * k, 0.006, 0x1b1a22, [sd * 0.036 * k, cy + 0.004 * k, fz + 0.012 * k], 7);   // cute dark oval eyes
    f.sph(0.016 * k, 0.0055, 0.006, S.longHair ? 0xb9625f : 0xb06a60, [0, cy - 0.046 * k, fz + 0.016 * k], 7);                     // small smile
    if (S.glasses) {   // slim dark half-rim rectangles
      const fr = 0x2d3036;
      for (const sd of [-1, 1]) {
        const x = sd * 0.036 * k, y = cy + 0.004 * k, z = fz + 0.024 * k;
        f.box(0.05 * k, 0.0022, 0.003, fr, [x, y + 0.0155 * k, z]);
        f.box(0.0022, 0.03 * k, 0.003, fr, [x + sd * 0.025 * k, y, z]);
        f.box(0.0022, 0.03 * k, 0.003, fr, [x - sd * 0.025 * k, y, z]);
        f.box(0.0022, 0.0022, 0.16 * k, fr, [sd * 0.09 * k, y + 0.01, z - 0.08 * k]);
      }
      f.box(0.02 * k, 0.002, 0.003, fr, [0, cy + 0.017 * k, fz + 0.024 * k]);
    }
    if (S.longHair) {
      // black hair: crown, centre-parted fringe falling past the ears, straight length goes in the separate hairBack mesh
      b.sph(0.097 * k, 0.112 * k, 0.108 * k, S.hair, [0, cy + 0.016 * k, -0.01], 14, { th: Math.PI * 0.56 });
      for (const sd of [-1, 1]) {
        b.sph(0.02, 0.12, 0.055, S.hair, [sd * 0.083 * k, cy - 0.06, 0.0], 8);                // curtains framing the face
        b.sph(0.03, 0.11, 0.03, S.hair, [sd * 0.088 * k, cy - 0.04, 0.045], 8, { r: [0, 0, sd * 0.1] });
      }
    } else {
      b.sph(0.094 * k, 0.108 * k, 0.103 * k, S.hair, [0, cy + 0.028 * k, -0.005], 14, { th: Math.PI * 0.52 });   // short cropped hair
      b.sph(0.075, 0.022, 0.055, S.hair, [0, cy + 0.098 * k, 0.04], 8, { r: [-0.25, 0, 0] });                    // hair swept up a little at the front
      b.sph(0.062, 0.03, 0.05, 0xdfae74, [0.006, cy + 0.118 * k, 0.05], 8, { r: [-0.5, 0, 0.12] });               // short tuft swept up at the front
      b.sph(0.07, 0.014, 0.02, 0xb98650, [0, cy + 0.066 * k, 0.088 * k], 7);                                      // fringe line above the forehead
      for (const sd of [-1, 1]) b.sph(0.035, 0.016, 0.035, 0xcf9a62, [sd * 0.04, cy + 0.1 * k, 0.0], 7);         // a little volume on top
      for (const sd of [-1, 1]) b.sph(0.012, 0.03, 0.04, S.hair, [sd * 0.088 * k, cy + 0.008, -0.03], 6);          // sideburns / temples
    }
    h.headMesh = mesh(b, head);
    rig.add(b.face, head, true);   // eyes, smile, glasses: in the body mesh but not in the outline
  }
  if (S.longHair) {   // hair down the back to mid-back: hangs from the neck, swings a little
    const hb = rig.mk(); hb.position.set(0, 0.655, -0.04); pelvis.add(hb); h.hairBack = hb;
    const b = new Bake();
    b.cyl(0.095, 0.1, -0.43, 0.0, S.hair, [0, 0, -0.045], 12, { s: [1, 1, 0.5] });          // straight sheet of hair
    b.sph(0.1, 0.06, 0.055, S.hair, [0, 0.0, -0.045], 10);
    for (const sd of [-1, 1]) b.cyl(0.032, 0.036, -0.3, -0.02, S.hair, [sd * 0.098, -0.012, 0.01], 7);   // locks falling over the shoulders in front
    b.cyl(0.0, 0.1, -0.47, -0.43, S.hair, [0, 0, -0.045], 12, { s: [1, 1, 0.5] });
    h.hairMesh = mesh(b, hb);
  }

  // ---- legs
  for (const sd of [-1, 1]) {
    const hipG = rig.mk(); hipG.position.set(sd * S.hipW, 0, 0); pelvis.add(hipG);
    const r0 = 0.078 * S.legR, r1 = 0.058 * S.legR, r2 = 0.046 * S.legR;
    let b = new Bake();
    b.cyl(r0, r1, -L1, 0, S.pants, [0, 0, 0], 10); b.sph(r0, r0, r0, S.pants, [0, 0, 0], 8); b.sph(r1, r1, r1, S.pants, [0, -L1, 0], 8);
    mesh(b, hipG);
    const knee = rig.mk(); knee.position.y = -L1; hipG.add(knee);
    b = new Bake();
    b.cyl(r1 * 0.98, r2, -L2, 0, S.pants, [0, 0, 0], 10);
    if (S.longHair) b.cyl(r2 * 1.02, r2 * 1.12, -L2 - 0.0, -L2 + 0.05, 0x35547f, [0, 0, 0], 10);   // turned-up jeans cuff
    mesh(b, knee);
    const foot = rig.mk(); foot.position.y = -L2; knee.add(foot);
    b = new Bake();
    b.sph(0.044 * S.legR, 0.034, 0.118 * S.legR, S.shoes, [0, -0.036, 0.045], 9);           // shoe upper
    b.sph(0.047 * S.legR, 0.014, 0.125 * S.legR, S.sole, [0, -0.06, 0.047], 9);             // sole
    b.sph(0.028, 0.026, 0.04, S.shoes, [0, -0.012, 0.0], 7);                                 // ankle
    mesh(b, foot);
    h.hips.push(hipG); h.knees.push(knee); h.feet.push(foot);
  }

  // ---- arms (shoulder group -> elbow group -> hand group); hung by two-bone IK in animate()
  const W = S.armW;
  for (const sd of [-1, 1]) {
    const sh = rig.mk(); sh.position.set(sd * S.shW, SHOULDER_Y, 0); pelvis.add(sh);
    let b = new Bake();
    b.cyl(0.054 * W, 0.045 * W, -A1, 0, S.top, [0, 0, 0], 10); b.sph(0.05 * W, 0.05 * W, 0.05 * W, S.top, [0, 0, 0], 9); b.sph(0.046 * W, 0.046 * W, 0.046 * W, S.top, [0, -A1, 0], 8);
    mesh(b, sh);
    const el = rig.mk(); el.position.y = -A1; sh.add(el);
    b = new Bake();
    b.cyl(0.045 * W, 0.034 * W, -A2, 0, S.top, [0, 0, 0], 10);
    b.cyl(0.037 * W, 0.04 * W, -A2 - 0.0, -A2 + 0.03, S.longHair ? 0xd6cab0 : 0x2b3a66, [0, 0, 0], 10);   // cuff
    mesh(b, el);
    const hd = rig.mk(); hd.position.y = -A2; el.add(hd);
    b = new Bake();
    b.sph(0.033 * W, 0.05 * W, 0.02, S.skin, [0, -0.045, 0.004], 8);                          // palm
    b.sph(0.012, 0.025, 0.012, S.skin, [sd * 0.0, -0.088, 0.012], 6);                        // fingers curling
    b.sph(0.01, 0.022, 0.01, S.skin, [0, -0.04, 0.026], 6, { r: [0.5, 0, 0] });              // thumb
    mesh(b, hd);
    h.shoulders.push(sh); h.elbows.push(el); h.hands.push(hd);
  }
  rig.finish(mat); root.scale.setScalar(S.sc); h.tris = rig.tris;
  h.shoulderY = SHOULDER_Y; h.shW = S.shW;
  h.armReach = A1 + A2;
  return h;
}

// shoulder position in root-local space for side index i (0 = -x, 1 = +x)
export function shoulderLocal(h, i, out) { return out.set((i ? 1 : -1) * h.shW, h.pelvisY + SHOULDER_Y, 0); }

const _d = new THREE.Vector3(), _e = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _pole = new THREE.Vector3(), _qa = new THREE.Quaternion();
function ik(h, i) {
  const sh = h.shoulders[i], el = h.elbows[i];
  shoulderLocal(h, i, _u);                                  // S
  _d.copy(h.armT[i]).sub(_u);                               // S -> T
  let d = _d.length();
  const dMax = A1 + A2 - 0.004, dMin = Math.abs(A1 - A2) + 0.02;
  d = clamp(d, dMin, dMax); _d.normalize();
  const a = (A1 * A1 - A2 * A2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, A1 * A1 - a * a));
  _pole.set((i ? 1 : -1) * 0.5, -0.45, -0.75);              // elbows point back and a little out
  _pole.addScaledVector(_d, -_pole.dot(_d)).normalize();
  _e.copy(_u).addScaledVector(_d, a).addScaledVector(_pole, hh);   // elbow, root-local
  _w.copy(_e).sub(_u).normalize();
  sh.quaternion.setFromUnitVectors(DOWN, _w);
  const tgt = _u.addScaledVector(_d, d);                    // the (clamped) wrist
  _w.copy(tgt).sub(_e).normalize().applyQuaternion(_qa.copy(sh.quaternion).invert());
  el.quaternion.setFromUnitVectors(DOWN, _w);
}

// advance the walk cycle by `adv` radians, pose legs, head, hair. walkAmt 0..1 = how much we are walking.
export function animateHuman(h, dt, adv, walkAmt, t) {
  h.gait += adv;
  const A = 0.36 * walkAmt;
  let maxDrop = 0;
  for (let i = 0; i < 2; i++) {
    const ph = h.gait + (i ? Math.PI : 0), al = A * Math.sin(ph), ka = 0.04 + walkAmt * 0.72 * Math.pow(Math.max(0, Math.cos(ph - 0.25)), 2);
    h.hips[i].rotation.x = -al; h.knees[i].rotation.x = ka;
    h.feet[i].rotation.x = al - ka + Math.max(0, -Math.sin(ph - 0.7)) * 0.35 * walkAmt;     // flat foot, toe-off at the back
    const drop = L1 * Math.cos(al) + L2 * Math.cos(al - ka);
    if (drop > maxDrop) maxDrop = drop;
  }
  h.pelvisY = maxDrop + ANKLE;
  h.pelvis.position.y = h.pelvisY;
  h.pelvis.rotation.y = 0;
  // free swing of the arms opposite to the legs (used by love.js to build armT)
  h.swing = Math.sin(h.gait + Math.PI) * 0.42 * walkAmt;
  h.head.rotation.set(h.headPitch, h.headYaw, 0, 'YXZ');
  if (h.hairBack) h.hairBack.rotation.x = 0.04 + 0.05 * walkAmt * (0.5 + 0.5 * Math.sin(h.gait * 2 + 0.5)) + 0.03 * Math.sin(t * 1.3);
}
// two-bone IK for both arms towards h.armT (root-local wrists)
export function solveArms(h) { ik(h, 0); ik(h, 1); }

// where a free-swinging hand goes (root-local), for side i; swing in radians (sign flipped per side)
export function freeHand(h, i, out) {
  shoulderLocal(h, i, out);
  const s = h.swing * (i ? -1 : 1);
  return out.add(_d.set((i ? 1 : -1) * 0.035, -0.585 * Math.cos(s), 0.585 * Math.sin(s)));
}
