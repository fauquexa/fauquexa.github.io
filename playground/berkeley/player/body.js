// The player's body: ONE builder that returns a skinned mesh and its named bones. Everything else (animation,
// controller, camera, vehicles) only talks to the bone names and the measurements below.
//
// Style: EXACTLY the toon crowd (life/people_toon.js). The mesh is the crowd person's own geometry (same builder, same
// head, eyes, cap, limbs, shoes, hands, backpack), bound to a skeleton at the crowd's proportions, with the same 3-band
// toon material (the face never drops below the mid band, also under the cap) and the same inverted-hull outline
// thickness. Only the colours set the player apart: a gold jacket, Cal-blue trousers and cap, white trainers, navy pack.
//
// Bones: root > hips > spine > chest > neck > head; chest > upperArmL > foreArmL > handL (and R);
//        hips > thighL > shinL > footL (and R). L is the character's left = +x in the rest pose.
// Rest pose: standing, facing +z, feet at y 0, arms down. The hips are lower than the old placeholder (0.667 instead of
// 0.98: the crowd's short legs), so anim.js reads its rest hip height from the skeleton.
import { personBuilder } from '../life/people_toon.js?v=7';

export const BODY = { hipsY: 0.667, eyeY: 1.5, headTopY: 1.75, seatToHips: 0.07 };

const KS = 1.075;                  // the crowd model is drawn 1.075x at scale 1
const KNEE = 0.3655, ELB = 0.86, SHO = 1.118;

// opts (all optional, defaults = the player): flags = override of the crowd's optional-part flags {1 pack, 3 cap, 6 long sleeves, ...},
// shortSleeves = forearms bare (crowd slot 7 = skin), hairStyle = crowd hair style 0 short / 1 long / 2 bun / 3 curls, extra(B) = add more crowd-builder geometry before skinning (love/humans.js), bareLegs = lower legs bare (crowd slot 8 = skin: shorts / skirt; player/avatar.js)
export function buildBody(THREE, look = {}, opts = {}) {
  const hex = (h) => new THREE.Color(h);
  const sat = (c, s) => { const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; return new THREE.Color(l + (c.r - l) * s, l + (c.g - l) * s, l + (c.b - l) * s); };
  const C = {
    shirt: sat(hex(look.shirt ?? 0xfdb515), 1.2), pants: sat(hex(look.pants ?? 0x003262), 1.1), skin: hex(look.skin ?? 0xd8946a),
    hair: hex(look.hair ?? 0x2a2230), shoes: hex(look.shoes ?? 0xffffff), pack: hex(look.pack ?? 0x2a3f8f), cap: hex(look.cap ?? 0x1c5fb8),
  };
  // the crowd's optional parts, fixed for the player: backpack, cap, long sleeves (jacket colour = shirt), short hair (hidden under the cap)
  const FLG = Object.assign({ 1: 1, 2: 0, 3: 1, 4: 0, 5: 0, 6: 1, 7: 0 }, opts.flags);
  const gateOk = (g) => {
    if (!g) return true;
    if (g > 47.5) { g -= 32; if (FLG[3]) return false; }
    if (g > 15.5) return !!(((g - 16) >> (opts.hairStyle || 0)) & 1);
    return !!FLG[g];
  };

  // ---- skeleton (rest pose, model space)
  const J = {
    hips: [0, 0.667, 0], spine: [0, 0.78, 0], chest: [0, 0.96, 0], neck: [0, 1.18, 0], head: [0, 1.22, 0],
    upperArmL: [0.242, SHO, 0], foreArmL: [0.242, ELB, 0], handL: [0.242, 0.66, 0],
    upperArmR: [-0.242, SHO, 0], foreArmR: [-0.242, ELB, 0], handR: [-0.242, 0.66, 0],
    thighL: [0.086, 0.667, 0], shinL: [0.086, KNEE, 0], footL: [0.086, 0.07, 0],
    thighR: [-0.086, 0.667, 0], shinR: [-0.086, KNEE, 0], footR: [-0.086, 0.07, 0],
  };
  const PARENT = {
    hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
    upperArmL: 'chest', foreArmL: 'upperArmL', handL: 'foreArmL', upperArmR: 'chest', foreArmR: 'upperArmR', handR: 'foreArmR',
    thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR',
  };
  const names = ['root', ...Object.keys(J)], idx = {}, bones = {}, list = [];
  names.forEach((n, i) => { idx[n] = i; const b = new THREE.Bone(); b.name = n; bones[n] = b; list.push(b); });
  for (const n of Object.keys(J)) {
    const p = PARENT[n], pj = p === 'root' ? [0, 0, 0] : J[p];
    bones[n].position.set(J[n][0] - pj[0], J[n][1] - pj[1], J[n][2] - pj[2]);
    bones[p].add(bones[n]);
  }

  // ---- geometry: the crowd person's, minus the parts this player does not wear
  const B = personBuilder();
  if (opts.extra) opts.extra(B);
  const nV = B.P.length / 3, keep = new Int32Array(nV).fill(-1), P = [], N = [], COL = [], SI = [], SW = [], FL = [], IDX = [];
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const add = (v) => {
    if (keep[v] >= 0) return keep[v];
    const slot = B.S[3 * v], part = B.S[3 * v + 1], gate = B.S[3 * v + 2];
    const x = B.P[3 * v] * KS, y = B.P[3 * v + 1] * KS, z = B.P[3 * v + 2] * KS;
    P.push(x, y, z); N.push(B.N[3 * v], B.N[3 * v + 1], B.N[3 * v + 2]);
    // colour by slot (the crowd's slot table)
    let c;
    if (slot === 7 && opts.shortSleeves) c = C.skin; else if (slot === 8 && opts.bareLegs) c = C.skin; else if (slot === 0 || slot === 9 || slot === 7) c = C.shirt; else if (slot === 1 || slot === 8) c = C.pants; else if (slot === 2) c = C.skin;
    else if (slot === 3) c = C.hair; else if (slot === 4) c = C.shoes; else if (slot === 5) c = gate === 1 ? C.pack : C.cap; else c = new THREE.Color().setRGB(B.F[3 * v], B.F[3 * v + 1], B.F[3 * v + 2]);
    COL.push(c.r, c.g, c.b);
    FL.push(slot === 2 && part === 0 ? 1 : 0, slot === 6 ? 1 : 0);
    // skin weights
    const L = part === 1 || part === 3 ? 'L' : 'R';
    let w = [];                                            // [boneName, weight] x <= 3
    if (part === 1 || part === 2) {
      if (slot === 4) w = [['foot' + L, 1]];
      else { const t = sm(KNEE - 0.07, KNEE + 0.07, y); w = [['thigh' + L, t], ['shin' + L, 1 - t]]; }
    } else if (part === 3 || part === 4) {
      if (slot === 2) w = [['hand' + L, 1]];
      else {
        const t = sm(ELB - 0.06, ELB + 0.06, y), c2 = sm(SHO - 0.02, SHO + 0.08, y) * 0.6;
        w = [['upperArm' + L, t * (1 - c2)], ['foreArm' + L, 1 - t], ['chest', t * c2]];
      }
    } else if (slot === 5 && gate === 1) w = [['chest', 1]];
    else if (y > 1.2) w = [['head', 1]];
    else { const wh = 1 - sm(0.6, 0.8, y), wc = sm(0.85, 1.05, y); w = [['hips', wh], ['spine', 1 - wh - wc], ['chest', wc]]; }
    for (let k = 0; k < 4; k++) { SI.push(k < w.length ? idx[w[k][0]] : 0); SW.push(k < w.length ? w[k][1] : 0); }
    keep[v] = P.length / 3 - 1;
    return keep[v];
  };
  for (let t = 0; t < B.TG.length; t++) {
    if (!gateOk(B.TG[t])) continue;
    IDX.push(add(B.I[3 * t]), add(B.I[3 * t + 1]), add(B.I[3 * t + 2]));
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(COL, 3));
  g.setAttribute('aFlag', new THREE.Float32BufferAttribute(FL, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  g.setIndex(IDX);
  g.computeBoundingSphere();
  g.boundingSphere.radius = 1.4;           // (posed limbs reach beyond the rest pose)

  // the crowd's material: 3 toon bands, face held at the mid band or lighter
  const grad = new THREE.DataTexture(new Uint8Array([85, 160, 255]), 3, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: grad });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec2 aFlag;\nvarying float vFace;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFace = aFlag.x;');
    sh.fragmentShader = 'varying float vFace;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      if (vFace > 0.5) reflectedLight.directDiffuse = max(reflectedLight.directDiffuse, diffuseColor.rgb * directionalLights[0].color * RECIPROCAL_PI * 0.72);
      #endif`);
  };
  mat.customProgramCacheKey = () => 'player-toon-body-2';
  const mesh = new THREE.SkinnedMesh(g, mat);
  mesh.name = 'player_body';
  mesh.add(bones.root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.frustumCulled = false;
  mesh.castShadow = false; mesh.receiveShadow = true;
  // the crowd's outline: 0.013 m, back faces pushed out along the skinned normal, 0.3x colour, lit (dims at night)
  const hmat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.BackSide });
  hmat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec2 aFlag;\n' + sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\n transformed += normalize(objectNormal) * 0.013; if (aFlag.y > 0.5) transformed = vec3(0.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.3;');
  };
  hmat.customProgramCacheKey = () => 'player-toon-hull-2';
  const hull = new THREE.SkinnedMesh(g, hmat);
  hull.name = 'player_outline'; hull.frustumCulled = false; hull.castShadow = false; hull.receiveShadow = false;
  hull.bind(mesh.skeleton, mesh.bindMatrix);
  mesh.add(hull);
  return { mesh, bones, material: mat, BODY };
}
