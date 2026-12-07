// Oski, the Cal mascot, in EXACTLY the crowd's / the player's toon style: player/body.js's buildBody() (the crowd person's own
// geometry, skeleton, 3-band toon material, inverted-hull outline) plus extra builder geometry for the costume. Modelled on
// real photos (life/oski_refs, Wikimedia Commons, viewing only): a tall rounded head with a TAN face and a big dark-brown mane
// (a forehead tuft, thick sides and a ruff), a long muzzle with a big glossy black nose, wide oval grey-white eyes with black rims
// and dark pupils, a calm smooth curved smile line (no teeth), small dark round ears half-hidden in the mane; a loose YELLOW
// button-up cardigan with a blue block C on the wearer's left chest; white gloves; dark navy trousers. Pure data + a pose
// function: no scene access (oski.js places and drives him).
import * as THREE from 'three';
import { buildBody } from '../player/body.js?v=av3';
import { createAnimator } from '../player/anim.js?v=4';

export const OSKI_SCALE = 1.06;        // a touch taller than the students (the head does the rest)
const TAN = 0xd8b07a, MANE = 0x3b2b1e, NOSE = 0x0c0c0e, SMILE = 0x2a1210, EYE = 0xe9ebe6, BLUE = 0x0a3fa0, BUTTON = 0xd6a300;
const HY = 1.43, HX = 0.3, HR = 0.29, HZ = 0.28;   // head centre and skull radii (crowd-model units; the crowd's own head is at 1.3, r 0.17)
const skullZ = (x, y) => 0.02 + HZ * Math.sqrt(Math.max(0, 1 - (x / HX) ** 2 - ((y - HY) / HR) ** 2));

// a thin bar between two points, flat-shaded, slot 6 = fixed colour with no outline (t = thickness across, ty = height)
function bar(B, a, b, t, fix, ty = t) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
  let sx = d[2] / l, sz = -d[0] / l; const sl = Math.hypot(sx, sz); if (sl < 0.2) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; } sx *= t / 2; sz *= t / 2;
  const pts = [];
  for (const p of [a, b]) for (const [su, uu] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([p[0] + sx * su, p[1] + uu * ty / 2, p[2] + sz * su]);
  const tris = []; for (const [i, j, k, m] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) tris.push([i, j, k], [i, k, m]);
  B.raw(pts, tris, { slot: 6, fix });
}

const mzZ = (x, y) => 0.23 + 0.17 * Math.sqrt(Math.max(0, 1 - (x / 0.17) ** 2 - ((y - (HY - 0.07)) / 0.12) ** 2)) + 0.008;   // front of the muzzle
const oskiExtra = (B) => {
  const tr = (y, rx, rz) => ({ y, rx, rz });
  // ---- body: round belly under a loose cardigan, a blue collar band, a block C on the wearer's left chest, buttons down the front
  B.ellipsoid(0.215, 0.19, 0.17, 3, 10, { slot: 9, tf: { p: [0, 0.72, 0.015] } });
  B.tube([tr(1.04, 0.17, 0.13), tr(1.14, 0.15, 0.115)], 10, { slot: 11, fix: 0xf0b800, capTop: false, capBot: false });   // knit collar
  const cz = 0.17, cx = 0.095;
  B.box(0.115, 0.036, 0.04, { slot: 6, fix: BLUE, tf: { p: [cx, 0.9, cz] } });
  B.box(0.115, 0.036, 0.04, { slot: 6, fix: BLUE, tf: { p: [cx, 0.7, cz] } });
  B.box(0.04, 0.236, 0.04, { slot: 6, fix: BLUE, tf: { p: [cx - 0.04, 0.8, cz] } });
  for (let i = 0; i < 4; i++) { const y = 0.5 + i * 0.13; B.ellipsoid(0.017, 0.017, 0.012, 1, 6, { slot: 6, fix: BUTTON, tf: { p: [-0.01, y, 0.015 + 0.19 * Math.sqrt(Math.max(0.2, 1 - ((y - 0.72) / 0.19) ** 2)) * 0.9 + 0.004] } }); }
  // ---- white gloves (crowd hand slot = skin, painted white by the look; these are the same slot, bound to the hand bones)
  for (const s of [1, -1]) B.ellipsoid(0.078, 0.092, 0.075, 3, 8, { slot: 2, part: s > 0 ? 3 : 4, tf: { p: [0.225 * s, 0.575, 0.0] } });
  // ---- the head: tan face inside a dark mane
  B.ellipsoid(HX, HR, HZ, 5, 14, { slot: 11, fix: TAN, tf: { p: [0, HY, 0.02] } });                                // face
  B.ellipsoid(0.34, 0.31, 0.27, 4, 12, { slot: 11, fix: MANE, tf: { p: [0, HY + 0.045, -0.1] } });                 // mane: top, back and sides
  B.ellipsoid(0.27, 0.15, 0.24, 3, 10, { slot: 11, fix: MANE, tf: { p: [0, HY - 0.26, -0.07] } });                 // ruff round the neck
  for (let i = 0; i < 5; i++) {                                                                                // the forehead tuft
    const u = (i - 2) / 2, x = u * 0.19;
    B.ellipsoid(0.07, 0.065, 0.075, 2, 7, { slot: 11, fix: MANE, tf: { p: [x, HY + 0.255 - Math.abs(u) * 0.05, skullZ(x, HY + 0.22) - 0.05] } });
  }
  B.ellipsoid(0.18, 0.12, 0.17, 4, 12, { slot: 11, fix: TAN, tf: { p: [0, HY - 0.07, 0.23] } });                   // long muzzle
  B.ellipsoid(0.074, 0.056, 0.06, 4, 12, { slot: 11, fix: NOSE, tf: { p: [0, HY - 0.045, 0.4] } });             // big glossy black nose
  // a smooth, calm smile: a curved line across the lower muzzle, curling up at both ends
  const sy = (x) => HY - 0.15 + 0.05 * (x / 0.12) ** 2, N = 8;
  for (let i = 0; i < N; i++) {
    const x0 = -0.12 + 0.24 * i / N, x1 = -0.12 + 0.24 * (i + 1) / N;
    bar(B, [x0, sy(x0), mzZ(x0, sy(x0))], [x1, sy(x1), mzZ(x1, sy(x1))], 0.016, SMILE, 0.021);
  }
  for (const s of [-1, 1]) {
    const ex = 0.125 * s, ey = HY + 0.085, z = skullZ(ex, ey);
    B.ellipsoid(0.098, 0.066, 0.035, 4, 14, { slot: 6, fix: 0x14110f, tf: { p: [ex, ey, z - 0.012] } });         // black rim
    B.ellipsoid(0.083, 0.052, 0.035, 4, 14, { slot: 6, fix: EYE, tf: { p: [ex, ey, z + 0.002] } });              // wide oval eye
    B.ellipsoid(0.034, 0.036, 0.022, 4, 12, { slot: 6, fix: 0x14110f, tf: { p: [ex - 0.014 * s, ey - 0.004, z + 0.03] } });   // pupil, looking a little in
    B.ellipsoid(0.011, 0.011, 0.01, 1, 6, { slot: 6, fix: 0xffffff, tf: { p: [ex - 0.005 * s, ey + 0.012, z + 0.048] } });   // highlight: friendly
    B.ellipsoid(0.075, 0.075, 0.04, 3, 8, { slot: 11, fix: MANE, tf: { p: [0.255 * s, HY + 0.255, -0.06] } });         // small round ears in the mane
  }
};

// colours: yellow cardigan (shirt slot), Cal-blue trousers, white gloves (skin slot: the crowd's head is hidden under the bear's)
export const OSKI_LOOK = { shirt: 0xffd21c, pants: 0x101c42, skin: 0xf6f3ea, hair: 0x3b2b1e, shoes: 0x1a1a22 };
export const OSKI_OPTS = { flags: { 1: 0, 3: 0, 6: 0 }, hairStyle: 0, extra: oskiExtra };

export function buildOski() {
  const b = buildBody(THREE, OSKI_LOOK, OSKI_OPTS);
  b.mesh.name = 'oski';
  // hold the whole bear head at the toon material's mid band or lighter (the crowd does this for faces: aFlag.x), also under trees
  { const g = b.mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, fl = g.attributes.aFlag, hi = b.mesh.skeleton.bones.indexOf(b.bones.head);
    for (let v = 0; v < si.count; v++) if (si.getX(v) === hi && sw.getX(v) > 0.99) fl.setX(v, 1);
    fl.needsUpdate = true; }
  const root = new THREE.Group(); root.name = 'OSKI'; root.add(b.mesh); root.scale.setScalar(OSKI_SCALE);
  b.material.customProgramCacheKey = () => 'oski-toon-body-1';
  const anim = createAnimator(b.bones);
  const tris = (b.mesh.geometry.index.count / 3) * 2;
  return { root, mesh: b.mesh, bones: b.bones, anim, tris };
}

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, w) => a + (b - a) * w;

// Pose: the shared walk cycle, then Oski's mascot overlay. adv = phase advance (rad), walk = 0..1 walking amount, t = clock,
// g = { kind: 'wave' | 'pump' | null, w: 0..1 blend, t: seconds into the gesture }, look = head yaw (rad, relative to his body).
export function poseOski(o, adv, walk, t, g, look) {
  const st = o.anim.st, B = o.bones;
  st.phase += adv; st.move = walk; st.t = t; st.look = 0;
  o.anim.apply();
  const ph = st.phase, m = walk, bob = Math.abs(Math.sin(ph));
  // the bouncy mascot walk: springy hips, a sway, wide arm swing, head rolling with the steps
  B.hips.position.y += 0.05 * bob * m;
  B.hips.rotation.z += 0.07 * Math.sin(ph) * m;
  B.spine.rotation.z += -0.05 * Math.sin(ph) * m;
  B.head.rotation.z += 0.09 * Math.sin(ph + 0.6) * m;
  B.head.rotation.x += 0.05 * Math.sin(2 * ph) * m;
  B.upperArmL.rotation.x += 0.28 * Math.sin(ph) * m; B.upperArmR.rotation.x -= 0.28 * Math.sin(ph) * m;
  B.upperArmL.rotation.z += 0.12 * m; B.upperArmR.rotation.z -= 0.12 * m;
  B.head.rotation.y += look;
  const w = g ? g.w : 0;
  if (w > 0.002) {
    const k = g.t;
    if (g.kind === 'wave') {
      // right arm up and out, the forearm swinging; the whole body leans into it, head cocked
      const sw = Math.sin(k * 10.5);
      const u = B.upperArmR, f = B.foreArmR;
      u.rotation.x = mix(u.rotation.x, -0.25, w); u.rotation.z = mix(u.rotation.z, -2.45, w);
      f.rotation.x = mix(f.rotation.x, -0.3, w); f.rotation.z = mix(f.rotation.z, -0.55 * sw, w);
      B.chest.rotation.z += -0.08 * w; B.head.rotation.z += 0.16 * w; B.hips.position.y += 0.015 * Math.abs(sw) * w;
    } else if (g.kind === 'pump') {
      // "Go Bears": fists pumped overhead alternately with a hop
      const p = k * 7.5, s = Math.sin(p), hop = Math.abs(Math.sin(p));
      const ur = B.upperArmR, ul = B.upperArmL, fr = B.foreArmR, fl = B.foreArmL;
      ur.rotation.x = mix(ur.rotation.x, -2.75 + 0.45 * s, w); ur.rotation.z = mix(ur.rotation.z, -0.6, w);
      ul.rotation.x = mix(ul.rotation.x, -2.75 - 0.45 * s, w); ul.rotation.z = mix(ul.rotation.z, 0.6, w);
      fr.rotation.x = mix(fr.rotation.x, -0.35 - 0.3 * s, w); fl.rotation.x = mix(fl.rotation.x, -0.35 + 0.3 * s, w);
      B.hips.position.y += 0.1 * hop * w; B.spine.rotation.x += 0.1 * (0.5 + 0.5 * s) * w - 0.05 * w;
      B.head.rotation.x += -0.18 * w; B.head.rotation.z += 0.1 * s * w;
      const lg = 0.5 * hop * w;
      B.thighL.rotation.x -= lg; B.thighR.rotation.x -= lg; B.shinL.rotation.x += 2 * lg; B.shinR.rotation.x += 2 * lg;
    }
  }
}
