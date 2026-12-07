// Alain and Leslie, in EXACTLY the crowd's / the player's toon style: player/body.js's buildBody() (the crowd person's own
// geometry, skeleton, 3-band toon material, inverted-hull outline) and player/anim.js's walk cycle. Only colours and hair set
// them apart. This file adds: their looks, the night-fill hook, and a two-bone arm IK (for the joined hands and the leash)
// that is applied on top of the walk cycle's own arm swing.
import * as THREE from 'three';
import { buildBody } from '../player/body.js?v=av3';
import { createAnimator } from '../player/anim.js?v=4';
import { clamp } from './geo.js';

// crowd rig measurements (body.js): shoulder / elbow / wrist heights
const A1 = 1.118 - 0.86, A2 = 0.86 - 0.66;      // upper arm, forearm
const DOWN = new THREE.Vector3(0, -1, 0);

// ---- crowd-builder extras (added to the crowd person's geometry before skinning; crowd-model coordinates, head centre y 1.3)
// a thin bar between two points (glasses frames), flat-shaded; slot 6 = fixed colour with no outline (the outline would fatten it)
function bar(B, a, b, t, fix, ty = t) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
  let sx = d[2] / l, sz = -d[0] / l; const sl = Math.hypot(sx, sz); if (sl < 0.2) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; } sx *= t / 2; sz *= t / 2;   // sideways = d x up
  const pts = [];
  for (const p of [a, b]) for (const [su, uu] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([p[0] + sx * su, p[1] + uu * ty / 2, p[2] + sz * su]);
  const tris = []; for (const [i, j, k, m] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) tris.push([i, j, k], [i, k, m]);
  B.raw(pts, tris, { slot: 6, fix });
}
function glasses(B, fix, t, cat) {
  const z = 0.186, hw = 0.052, hh = 0.04;
  for (const s of [-1, 1]) {
    const cx = 0.07 * s, cy = 1.31, x0 = cx - hw, x1 = cx + hw, y0 = cy - hh, y1 = cy + hh;
    bar(B, [x0, y1, z], [x1, y1, z], t, fix, cat ? t * 1.5 : t); bar(B, [x0, y0, z], [x1, y0, z], t, fix);
    bar(B, [x0, y0, z], [x0, y1, z], t, fix); bar(B, [x1, y0, z], [x1, y1, z], t, fix);
    if (cat) bar(B, [cx + hw * s * 0.75, y1 - 0.004, z], [cx + (hw + 0.022) * s, y1 + 0.02, z - 0.002], t * 1.2, fix);   // cat-eye flick at the outer corner
    bar(B, [cx + hw * s, cy + hh * 0.6, z], [0.168 * s, cy + 0.02, 0.03], t * 0.8, fix);                                // temple arm to the ear
  }
  bar(B, [-0.018, 1.322, z], [0.018, 1.322, z], t, fix);                                                                // bridge
}
const alainExtra = (B) => {
  B.ellipsoid(0.1, 0.03, 0.09, 2, 8, { slot: 3, tf: { p: [0.02, 1.505, 0.085], rx: -0.3 } });   // a little volume swept up at the front (the crowd's short-hair cap does the rest)                          // hair swept up and back
  B.ellipsoid(0.158, 0.105, 0.125, 4, 10, { slot: 11, fix: 0x9a7b54, tf: { p: [0, 1.18, 0.04] } });                   // short trimmed beard: one piece, ear to ear
  const tr = (y, rx, rz) => ({ y, rx, rz });
  B.tube([tr(1.05, 0.158, 0.116), tr(1.125, 0.125, 0.095)], 8, { slot: 11, fix: 0x667a57, capTop: false, capBot: false });   // shirt collar
  B.tube([tr(0.58, 0.014, 0.137), tr(0.78, 0.014, 0.12), tr(1.03, 0.014, 0.133)], 4, { slot: 11, fix: 0x667a57, capTop: false, capBot: false, flat: true });   // button placket
  B.tube([tr(0.56, 0.205, 0.138), tr(0.52, 0.205, 0.138)], 8, { slot: 11, fix: 0x7d8f6a, capTop: false, capBot: false });   // untucked hem flaring over the hips
  glasses(B, 0x20242a, 0.007, false);
};
const leslieExtra = (B) => {
  B.ellipsoid(0.172, 0.08, 0.125, 3, 10, { slot: 3, tf: { p: [0, 1.44, 0.082], rx: 0.28 } });                          // bangs
  for (const s of [-1, 1]) {                                                                                           // wavy locks past the shoulders
    B.ellipsoid(0.045, 0.1, 0.075, 3, 8, { slot: 3, tf: { p: [0.158 * s, 1.22, -0.02] } });
    B.ellipsoid(0.048, 0.1, 0.075, 3, 8, { slot: 3, tf: { p: [0.185 * s, 1.1, -0.03] } });
    B.ellipsoid(0.048, 0.1, 0.075, 3, 8, { slot: 3, tf: { p: [0.162 * s, 0.98, -0.03] } });
  }
  const RUST = 0xa4553a, tr = (y, rx, rz) => ({ y, rx, rz });
  B.tube([tr(0.6, 0.2, 0.136), tr(0.78, 0.172, 0.122), tr(1.0, 0.2, 0.136)], 10, { slot: 11, fix: RUST, capTop: false, capBot: false });   // pinafore bodice, square neckline
  for (const s of [-1, 1]) B.ellipsoid(0.04, 0.075, 0.14, 3, 8, { slot: 11, fix: RUST, tf: { p: [0.098 * s, 1.07, -0.005] } });           // straps
  B.tube([tr(0.7, 0.205, 0.14), tr(0.5, 0.27, 0.205), tr(0.3, 0.335, 0.275)], 12, { slot: 11, fix: RUST, capTop: false, capBot: false });  // flared knee-length skirt
  glasses(B, 0x0b0b0e, 0.013, true);
};

export const ALAIN = {
  name: 'Alain', sc: 1.0,
  look: { shirt: 0x7d8f6a, pants: 0x4a545a, skin: 0xf6c3a0, hair: 0xb99a6b, shoes: 0x3a2a20 },
  opts: { flags: { 1: 0, 3: 0, 6: 0 }, hairStyle: 0, shortSleeves: true, extra: alainExtra },
};
export const LESLIE = {
  name: 'Leslie', sc: 0.95,
  look: { shirt: 0x1d1c22, pants: 0x15151a, skin: 0xfdd0b0, hair: 0x15110f, shoes: 0x4a3326 },
  opts: { flags: { 1: 0, 3: 0, 6: 1 }, hairStyle: 1, extra: leslieExtra },
};

// `fill`: love.js' night-fill uniform ({ value }) so the couple stays readable at night
export function buildHuman(S, fill) {
  const b = buildBody(THREE, S.look, S.opts);
  const root = new THREE.Group(); root.add(b.mesh); root.scale.setScalar(S.sc);
  const mat = b.material, prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.uniforms.uFill = fill;
    sh.fragmentShader = 'uniform float uFill;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uFill + vec3(uFill * 0.06);');
  };
  mat.customProgramCacheKey = () => 'love-toon-body-1';
  const anim = createAnimator(b.bones);
  const tris = (b.mesh.geometry.index.count / 3) * 2;
  return { S, root, mesh: b.mesh, bones: b.bones, anim, tris, headYaw: 0, wrist: new THREE.Vector3(), jw: [0, 0] };
}

// walk cycle: legs, spine, head, free arm swing (player/anim.js). phase advances by `adv` radians.
export function animateHuman(h, dt, adv, walkAmt, t) {
  const st = h.anim.st;
  st.phase += adv; st.move = walkAmt; st.t = t; st.look = h.headYaw;
  h.anim.apply();
  h.root.updateMatrixWorld(true);
}

// world position of the shoulder bone for arm i (1 = character's left = +x, 0 = right)
export function shoulderWorld(h, i, out) { return out.setFromMatrixPosition(h.bones[i ? 'upperArmL' : 'upperArmR'].matrixWorld); }

const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3(), _pole = new THREE.Vector3(), _w = new THREE.Vector3();
const _qu = new THREE.Quaternion(), _qf = new THREE.Quaternion(), _qi = new THREE.Quaternion();
// two-bone IK: put the hand of arm i at world point T (clamped to the arm's reach), blended with the walk cycle's pose by w.
// Writes the resulting wrist (world) into h.wrist and returns it. Needs h.root's world matrices current.
export function armIK(h, i, T, w) {
  const ua = h.bones[i ? 'upperArmL' : 'upperArmR'], fa = h.bones[i ? 'foreArmL' : 'foreArmR'], chest = h.bones.chest, side = i ? 1 : -1;
  _t.copy(T); chest.worldToLocal(_t);                      // target in the chest's frame (the shoulder bones are chest children)
  _d.copy(_t).sub(ua.position);
  let d = clamp(_d.length(), Math.abs(A1 - A2) + 0.02, A1 + A2 - 0.004); _d.normalize();
  const a = (A1 * A1 - A2 * A2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, A1 * A1 - a * a));
  _pole.set(side * 0.45, -0.55, -0.7); _pole.addScaledVector(_d, -_pole.dot(_d)).normalize();   // elbow back, down and a little out
  _e.copy(ua.position).addScaledVector(_d, a).addScaledVector(_pole, hh);
  _w.copy(_e).sub(ua.position).normalize();
  _qu.setFromUnitVectors(DOWN, _w);
  _t.copy(ua.position).addScaledVector(_d, d);             // the (clamped) wrist, chest frame
  _w.copy(_t).sub(_e).normalize().applyQuaternion(_qi.copy(_qu).invert());
  _qf.setFromUnitVectors(DOWN, _w);
  if (w < 1) { ua.quaternion.slerp(_qu, w); fa.quaternion.slerp(_qf, w); } else { ua.quaternion.copy(_qu); fa.quaternion.copy(_qf); }
  return h.wrist.copy(chest.localToWorld(_t));
}
