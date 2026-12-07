// The player's body: ONE builder that returns a skinned mesh and its named bones. Everything else (animation,
// controller, camera, vehicles) only talks to the bone names and the measurements below, so another art style can be
// dropped in by replacing this file (same export, same bone names, same rest pose: standing, facing +z, feet at y 0,
// arms hanging down).
//
// Style: toon / cel-shaded, matching the crowd (life/people_toon.js): chunky head, big hands and shoes, 3-band toon lighting
// (the face never drops below the mid band, also under the cap), and an inverted-hull outline (a second SkinnedMesh sharing
// the skeleton, a child of `mesh`, so it follows its visibility). The player's signature look: a gold jacket with a hood,
// Cal-blue trousers and cap, white trainers and a navy backpack, so they stand out of the crowd. Same bones and rest pose.
//
// Bones: root > hips > spine > chest > neck > head; chest > upperArmL > foreArmL > handL (and R);
//        hips > thighL > shinL > footL (and R). L is the character's left = +x in the rest pose.

export const BODY = { hipsY: 0.98, eyeY: 1.64, headTopY: 1.87, seatToHips: 0.07 };

export function buildBody(THREE, look = {}) {
  const C = {
    skin: look.skin ?? 0xd8946a, shirt: look.shirt ?? 0xfdb515, pants: look.pants ?? 0x003262, shoes: look.shoes ?? 0xf4f4f0,
    hair: look.hair ?? 0x2a1c12, pack: look.pack ?? 0x1b2a5a, sole: 0x2b2f3a, cap: look.cap ?? 0x003262, brim: look.brim ?? 0xfdb515, eye: 0x1b1a22,
  };
  // ---- skeleton (rest pose, model space)
  const J = {
    hips: [0, 0.98, 0], spine: [0, 1.1, 0], chest: [0, 1.27, 0], neck: [0, 1.5, 0], head: [0, 1.58, 0],
    upperArmL: [0.2, 1.44, 0], foreArmL: [0.215, 1.16, 0], handL: [0.225, 0.9, 0],
    upperArmR: [-0.2, 1.44, 0], foreArmR: [-0.215, 1.16, 0], handR: [-0.225, 0.9, 0],
    thighL: [0.095, 0.93, 0], shinL: [0.098, 0.51, 0], footL: [0.1, 0.085, 0],
    thighR: [-0.095, 0.93, 0], shinR: [-0.098, 0.51, 0], footR: [-0.1, 0.085, 0],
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

  // ---- geometry
  const P = [], N = [], COL = [], SI = [], SW = [], IDX = [], FL = [];     // FL: (face, no outline) per vertex
  let flag = [0, 0];
  const col = new THREE.Color();
  // a tapered elliptical tube with rounded ends between y0 (bottom) and y1 (top), centre (cx, cz);
  // weight(y) -> [boneA, wA, boneB] (wB = 1 - wA)
  function tube(cx, cz, y0, y1, rx0, rz0, rx1, rz1, color, weight, { seg = 10, rings = 4, cap = 0.6 } = {}) {
    col.setHex(color);
    const base = P.length / 3, rows = [];
    const ring = (y, rx, rz, k) => rows.push([y, rx * k, rz * k]);
    ring(y0 - Math.min(rx0, rz0) * cap * 0.85, rx0, rz0, 0.0001);
    ring(y0 - Math.min(rx0, rz0) * cap * 0.55, rx0, rz0, 0.72);
    for (let r = 0; r <= rings; r++) { const u = r / rings; ring(y0 + (y1 - y0) * u, rx0 + (rx1 - rx0) * u, rz0 + (rz1 - rz0) * u, 1); }
    ring(y1 + Math.min(rx1, rz1) * cap * 0.55, rx1, rz1, 0.72);
    ring(y1 + Math.min(rx1, rz1) * cap * 0.85, rx1, rz1, 0.0001);
    for (const [y, rx, rz] of rows) {
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2, x = Math.sin(a) * rx, z = Math.cos(a) * rz;
        P.push(cx + x, y, cz + z);
        N.push(0, 1, 0); COL.push(col.r, col.g, col.b); FL.push(flag[0], flag[1]);
        const [ba, wa, bb] = weight(y);
        SI.push(idx[ba], idx[bb], 0, 0); SW.push(wa, 1 - wa, 0, 0);
      }
    }
    for (let r = 0; r < rows.length - 1; r++) for (let s = 0; s < seg; s++) {
      const a = base + r * seg + s, b = base + r * seg + (s + 1) % seg, c = a + seg, d = b + seg;
      IDX.push(a, b, c, b, d, c);
    }
  }
  // ellipsoid
  function blob(cx, cy, cz, rx, ry, rz, color, bone, { seg = 12, rings = 8, from = 0, to = 1 } = {}) {
    col.setHex(color);
    const base = P.length / 3;
    for (let r = 0; r <= rings; r++) {
      const ph = Math.PI * (from + (to - from) * r / rings), sy = Math.cos(ph), sr = Math.sin(ph);
      for (let s = 0; s < seg; s++) {
        const a = (s / seg) * Math.PI * 2;
        P.push(cx + Math.sin(a) * sr * rx, cy + sy * ry, cz + Math.cos(a) * sr * rz); N.push(0, 1, 0); COL.push(col.r, col.g, col.b); FL.push(flag[0], flag[1]);
        SI.push(idx[bone], 0, 0, 0); SW.push(1, 0, 0, 0);
      }
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) {
      const a = base + r * seg + s, b = base + r * seg + (s + 1) % seg, c = a + seg, d = b + seg;
      IDX.push(a, c, b, b, c, d);
    }
  }
  // box (flat-ish, for shoes and the backpack)
  function box(x0, y0, z0, x1, y1, z1, color, bone) { blob((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2, color, bone, { seg: 8, rings: 4 }); }
  const lin = (bA, bB, yA, yB) => (y) => {        // blend from bone A (above yA) to bone B (below yB), half-half at the joint
    if (y >= yA) return [bA, 1, bB];
    if (y <= yB) return [bB, 1, bA];
    return [bA, (y - yB) / (yA - yB), bB];
  };
  const one = (b) => () => [b, 1, b];
  // legs (chunky, big trainers)
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1, x = 0.1 * sx;
    tube(x, 0, 0.53, 0.95, 0.082, 0.086, 0.104, 0.106, C.pants, (y) => (y > 0.88 ? lin('hips', 'thigh' + s, 0.95, 0.88)(y) : y < 0.58 ? lin('thigh' + s, 'shin' + s, 0.58, 0.47)(y) : ['thigh' + s, 1, 'hips']));
    tube(x, 0, 0.1, 0.52, 0.064, 0.07, 0.08, 0.085, C.pants, (y) => (y > 0.47 ? lin('thigh' + s, 'shin' + s, 0.56, 0.47)(y) : ['shin' + s, 1, 'foot' + s]));
    box(x - 0.07, 0.0, -0.09, x + 0.07, 0.115, 0.2, C.shoes, 'foot' + s);
    box(x - 0.073, 0.0, -0.095, x + 0.073, 0.03, 0.205, C.sole, 'foot' + s);
  }
  // torso
  tube(0, 0, 0.86, 1.05, 0.18, 0.12, 0.185, 0.12, C.pants, lin('spine', 'hips', 1.06, 0.98), { cap: 0.3 });
  tube(0, 0, 1.02, 1.26, 0.175, 0.125, 0.195, 0.135, C.shirt, (y) => (y > 1.2 ? lin('chest', 'spine', 1.27, 1.2)(y) : lin('spine', 'hips', 1.06, 0.99)(y)), { cap: 0.2 });
  tube(0, 0, 1.24, 1.47, 0.198, 0.136, 0.215, 0.13, C.shirt, (y) => (y < 1.29 ? lin('chest', 'spine', 1.29, 1.22)(y) : ['chest', 1, 'neck']), { cap: 0.45 });
  blob(0, 1.52, -0.1, 0.13, 0.085, 0.075, C.shirt, 'neck', { seg: 10, rings: 5 });                      // hood
  tube(0, 0, 1.45, 1.6, 0.062, 0.064, 0.06, 0.062, C.skin, lin('neck', 'chest', 1.52, 1.47), { cap: 0.2 });
  // head (big), eyes, hair under the cap, cap
  flag = [1, 0]; blob(0, 1.7, 0.01, 0.152, 0.166, 0.148, C.skin, 'head', { seg: 14, rings: 10 }); flag = [0, 0];
  flag = [0, 1]; for (const sx of [-1, 1]) blob(0.058 * sx, 1.705, 0.143, 0.02, 0.034, 0.014, C.eye, 'head', { seg: 8, rings: 5 }); flag = [0, 0];
  blob(0, 1.7, -0.075, 0.15, 0.13, 0.095, C.hair, 'head', { seg: 12, rings: 7 });
  blob(0, 1.775, -0.012, 0.162, 0.125, 0.16, C.cap, 'head', { seg: 14, rings: 8, from: 0, to: 0.56 });
  blob(0, 1.752, 0.155, 0.13, 0.014, 0.12, C.brim, 'head', { seg: 12, rings: 4 });
  // arms
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1;
    tube(0.222 * sx, 0, 1.17, 1.45, 0.058, 0.062, 0.074, 0.076, C.shirt, (y) => (y > 1.38 ? lin('chest', 'upperArm' + s, 1.47, 1.38)(y) : y < 1.22 ? lin('upperArm' + s, 'foreArm' + s, 1.22, 1.12)(y) : ['upperArm' + s, 1, 'chest']));
    tube(0.232 * sx, 0, 0.93, 1.18, 0.05, 0.052, 0.058, 0.06, C.shirt, (y) => (y > 1.12 ? lin('upperArm' + s, 'foreArm' + s, 1.2, 1.12)(y) : ['foreArm' + s, 1, 'hand' + s]));
    blob(0.236 * sx, 0.86, 0.005, 0.05, 0.08, 0.056, C.skin, 'hand' + s, { seg: 10, rings: 6 });
  }
  // backpack
  box(-0.17, 1.02, -0.29, 0.17, 1.4, -0.13, C.pack, 'chest');

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(COL, 3));
  g.setAttribute('aFlag', new THREE.Float32BufferAttribute(FL, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
  g.setIndex(IDX);
  g.computeVertexNormals();
  {   // weld the normals of coincident vertices (pole rings, seams) so the outline hull has no cracks
    const nrm = g.attributes.normal, pos = g.attributes.position, acc = new Map(), keys = [];
    for (let i = 0; i < pos.count; i++) {
      const k = Math.round(pos.getX(i) * 4000) + ',' + Math.round(pos.getY(i) * 4000) + ',' + Math.round(pos.getZ(i) * 4000) + ',' + Math.round(COL[3 * i] * 50) + Math.round(COL[3 * i + 1] * 50) + Math.round(COL[3 * i + 2] * 50);
      keys.push(k); const e = acc.get(k) || [0, 0, 0]; e[0] += nrm.getX(i); e[1] += nrm.getY(i); e[2] += nrm.getZ(i); acc.set(k, e);
    }
    for (let i = 0; i < pos.count; i++) { const e = acc.get(keys[i]), l = Math.hypot(e[0], e[1], e[2]) || 1; nrm.setXYZ(i, e[0] / l, e[1] / l, e[2] / l); }
  }
  g.computeBoundingSphere();
  g.boundingSphere.radius = 1.4;           // (posed limbs reach beyond the rest pose)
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
  mat.customProgramCacheKey = () => 'player-toon-body-1';
  const mesh = new THREE.SkinnedMesh(g, mat);
  mesh.name = 'player_body';
  mesh.add(bones.root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.frustumCulled = false;
  mesh.castShadow = false; mesh.receiveShadow = true;
  // outline: back faces pushed out along the skinned normal, dark, lit (so it dims at night instead of glowing)
  const hmat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.BackSide });
  hmat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute vec2 aFlag;\n' + sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\n transformed += normalize(objectNormal) * 0.016; if (aFlag.y > 0.5) transformed = vec3(0.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.3;');
  };
  hmat.customProgramCacheKey = () => 'player-toon-hull-1';
  const hull = new THREE.SkinnedMesh(g, hmat);
  hull.name = 'player_outline'; hull.frustumCulled = false; hull.castShadow = false; hull.receiveShadow = false;
  hull.bind(mesh.skeleton, mesh.bindMatrix);
  mesh.add(hull);
  return { mesh, bones, material: mat, BODY };
}
