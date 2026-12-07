// Rigby, Frank and Dolly, ported from the cat game (playground/cats.html): same proportions (metres), colours and parts,
// merged into a few meshes per animal with flat-shaded per-triangle colours. Kittens use single-piece legs.
import * as THREE from 'three';
import { Bake, Rig, clamp, hash3 } from './geo.js';

// chamfered box (cats.html rbox)
function rbox(w, h, d, r, seg = 2) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg), p = g.attributes.position;
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(clamp(v.x, -hw, hw), clamp(v.y, -hh, hh), clamp(v.z, -hd, hd));
    v.sub(c); if (v.lengthSq() > 0) v.setLength(r); v.add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  const ng = g.toNonIndexed(); ng.computeVertexNormals(); return ng;
}
let RIG = null;
const mesh = (b, mat, parent) => RIG.add(b, parent);

// ===================================================================== Rigby, the Rhodesian Ridgeback
const DOG = { COAT: 0xc07d45, BELLY: 0xd49c66, DARK: 0x4b2f20, EAR: 0x6a3d22, RIDGE: 0x7c4523, CROWN: 0x67381b, WHITE: 0xf1e6d6, NOSE: 0x1d1917 };

export function buildDog(mat) {
  const { COAT, BELLY, DARK, EAR, RIDGE, CROWN, WHITE, NOSE } = DOG;
  const root = new THREE.Group(); RIG = new Rig(root); const d = { root, phase: 0, wag: 0, legs: [], tail: [], speed: 0 };
  const hip = RIG.mk(); hip.position.y = 0.5; root.add(hip); d.hip = hip;   // z = 0 at the haunches (cats.html used 0.2 less)
  // painted blob: col(dx, dy, dz) gets the unit-sphere direction of each face
  const blob = (b, sx, sy, sz, col, p, seg) => b.sph(sx, sy, sz, (x, y, z) => {
    const dx = (x - p[0]) / sx, dy = (y - p[1]) / sy, dz = (z - p[2]) / sz, l = Math.hypot(dx, dy, dz) || 1; return col(dx / l, dy / l, dz / l);
  }, p, seg, { flat: true });
  const ridge = (x, y, az) => {
    for (const cx of [-0.032, 0.032]) if (y > 0.4 && Math.hypot(x * 0.13 - cx, az - 0.455) < 0.022) return CROWN;
    const w = 0.33 * clamp((az - 0.04) / 0.2, 0, 1);
    return y > 0.6 && az > 0.04 && az < 0.5 && Math.abs(x) < w ? RIDGE : null;
  };
  const strip = (x, y, az) => (y < -0.25 && Math.abs(x) < 0.42 * clamp((az - 0.06) / 0.22, 0, 1) ? WHITE : BELLY);
  {   // body: haunches, back half, front half, chest with the white band, lighter underside
    const b = new Bake();
    b.sph(0.125, 0.14, 0.16, COAT, [0, 0, 0], 9, { flat: true });
    blob(b, 0.128, 0.143, 0.2, (x, y, z) => ridge(x, y, 0.1 + z * 0.2) || COAT, [0, -0.01, 0.1], 18);
    blob(b, 0.13, 0.145, 0.22, (x, y, z) => ridge(x, y, 0.32 + z * 0.22) || COAT, [0, -0.012, 0.32], 18);
    blob(b, 0.14, 0.17, 0.17, (x, y, z) => ((z > 0.5 && y < 0.1 && Math.abs(x) < 0.46) || (y < -0.55 && Math.abs(x) < 0.4) ? WHITE : ridge(x * 0.14 / 0.13, y, 0.42 + z * 0.17) || COAT), [0, -0.035, 0.42], 16);
    blob(b, 0.1, 0.07, 0.13, (x, y, z) => strip(x, y, 0.15 + z * 0.13), [0, -0.105, 0.15], 10);
    blob(b, 0.1, 0.07, 0.15, (x, y, z) => strip(x, y, 0.3 + z * 0.15), [0, -0.11, 0.3], 10);
    d.body = mesh(b, mat, hip);
  }
  // neck on a hinge at the shoulders, with the red collar; the head hangs off it
  const neckG = RIG.mk(); neckG.position.set(0, 0.08, 0.5); neckG.rotation.order = 'YXZ'; hip.add(neckG); d.neck = neckG;
  {
    const b = new Bake();
    b.cyl(0.065, 0.09, -0.11, 0.11, COAT, [0, 0.05, 0.08], 7, { r: [0.62, 0, 0], flat: true });
    b.add(new THREE.TorusGeometry(0.08, 0.009, 5, 12), 0xb3262e, { p: [0, 0.074, 0.097], r: [0.62 - Math.PI / 2, 0, 0] }, true);   // collar
    mesh(b, mat, neckG);
  }
  const head = RIG.mk(); head.position.set(0, 0.14, 0.15); neckG.add(head); d.head = head;
  {
    const b = new Bake();
    b.add(rbox(0.145, 0.12, 0.16, 0.04), COAT, {}, true);                                  // skull
    b.sph(0.078, 0.055, 0.085, COAT, [0, 0.04, -0.005], 12, { flat: true });               // domed crown
    b.add(rbox(0.07, 0.065, 0.15, 0.025), DARK, { p: [0, -0.03, 0.135] }, true);           // long dark ridgeback muzzle
    b.add(rbox(0.05, 0.035, 0.03, 0.01), NOSE, { p: [0, -0.005, 0.2] }, true);             // nose
    for (const s of [-1, 1]) {
      b.sph(0.014, 0.014, 0.014, 0x241a14, [s * 0.042, 0.022, 0.08], 6, { flat: true });
      b.add(rbox(0.07, 0.1, 0.018, 0.008), EAR, { p: [s * 0.078, -0.012, -0.01], r: [0.1, s * 0.25, s * 0.28] }, true);   // soft, floppy ears
    }
    b.box(0.035, 0.008, 0.05, 0xd9737c, [0, -0.075, 0.14], [0.55, 0, 0], true);            // tongue out: he is happy
    mesh(b, mat, head);
  }
  // legs: a thigh and a lower leg each, hinged at the top
  for (const [side, front] of [[-1, 1], [1, 1], [-1, 0], [1, 0]]) {
    const top = RIG.mk(); top.position.set(side * 0.085, -0.04, front ? 0.44 : 0.0); hip.add(top);
    let b = new Bake();
    b.cyl(front ? 0.04 : 0.055, 0.03, -0.23, 0, COAT, [0, 0, 0], 7, { flat: true });
    mesh(b, mat, top);
    const knee = RIG.mk(); knee.position.y = -0.23; top.add(knee);
    b = new Bake();
    b.cyl(0.028, 0.022, -0.23, 0, COAT, [0, 0, 0], 7, { flat: true });
    b.sph(0.034, 0.022, 0.045, COAT, [0, -0.235, 0.015], 6, { flat: true });
    mesh(b, mat, knee);
    d.legs.push({ top, knee, side, front });
  }
  // tail: long, smoothly tapering, six short links with round joints so it bends like a curve; wags
  let parent = RIG.mk(); parent.position.set(0, 0.05, -0.13); parent.rotation.order = 'YXZ'; hip.add(parent);
  for (let i = 0; i < 6; i++) {
    const g = RIG.mk(); if (i) g.position.set(0, 0, -0.07); else g.rotation.order = 'YXZ'; parent.add(g);
    const r0 = 0.03 - 0.0036 * i, r1 = 0.03 - 0.0036 * (i + 1), b = new Bake();
    b.cyl(r0, r1, -0.035, 0.035, COAT, [0, 0, -0.035], 7, { r: [Math.PI / 2, 0, 0], flat: true });
    b.sph(r1, r1, r1, COAT, [0, 0, -0.07], 7, { flat: true });
    mesh(b, mat, g);
    d.tail.push(g); parent = g;
  }
  RIG.finish(mat); d.tris = RIG.tris;
  return d;
}

// speed in m/s; lookYaw toward whoever he is looking at. cats.html's walk pose and gait.
export function animateDog(d, dt, t, speed, lookYaw) {
  d.speed = speed;
  d.phase += speed * dt * (Math.PI * 2 / 0.9);
  const k = Math.min(1, speed / 0.4), sw = k * 0.52, bob = Math.abs(Math.sin(d.phase)) * 0.014 * Math.min(1, speed / 0.3);
  const P = { hipY: 0.5, fl: 0, fk: 0, hl: 0.12, hk: -0.28, head: 0.12 + (1 - k) * 0.1, tail: 0.3 };
  d.hip.position.y = P.hipY + bob + Math.sin(t * 2.4) * 0.003;
  for (const L of d.legs) {
    const ph = d.phase + (L.front ? 0 : Math.PI) + (L.side > 0 ? Math.PI : 0), swing = Math.sin(ph) * sw;
    if (L.front) { L.top.rotation.x = P.fl + swing; L.knee.rotation.x = P.fk + Math.max(0, -Math.cos(ph)) * sw * 0.9; }
    else { L.top.rotation.x = P.hl + swing; L.knee.rotation.x = P.hk - Math.max(0, Math.cos(ph)) * sw * 0.6; }
  }
  d.neck.rotation.x = 0;
  d.head.rotation.set(P.head - 0.35 + Math.sin(d.phase * 2) * 0.03 * k, lookYaw, Math.sin(t * 0.8) * 0.03);
  d.wag += dt * 11;
  const tx0 = P.tail * 0.5 + 0.25;
  d.tail.forEach((g, i) => { g.rotation.y = Math.sin(d.wag - i * 0.5) * (i ? 0.2 : 0.4); g.rotation.x = i === 0 ? tx0 : 0.08 + (i >= 4 ? 0.1 : 0); });
}
export function dogCollar(d, out) { d.neck.updateWorldMatrix(true, false); return d.neck.localToWorld(out.set(0, 0.0275, 0.162)); }

// ===================================================================== Dolly and Frank
export const DOLLY = { name: 'Dolly', scale: 0.8, girth: 0.97, head: 1.1, cheeks: 1.0, eye: 0xe6ad3c, tufts: 1, idx: 4 };
export const FRANK = { name: 'Frank', scale: 1.12, girth: 1.1, head: 1.0, cheeks: 1.14, eye: 0xdcb83e, tufts: 0.7, idx: 5 };

const furCol = (x, y, z) => { const n = hash3(Math.round(x * 400), Math.round(y * 400), Math.round(z * 400)); return new THREE.Color(0x1d1c20).multiplyScalar(0.9 + n * 0.25); };

function shag(geo, amt, idx) {   // cats.html: fluffy fur, vertices pushed out by a position hash so the facets turn into tufts
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), h = hash3(Math.round(x * 997), Math.round(y * 991), Math.round(z * 983) + idx * 13), k = 1 + amt * (h - 0.25);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return geo;
}
const ell = (ws, hs, alongZ) => { const g = new THREE.SphereGeometry(1, Math.max(6, Math.round(ws * 0.36)), Math.max(3, Math.round(hs * 0.36))); if (alongZ) g.rotateX(Math.PI / 2); return g; };

function makeHatInto(b, pre) {   // Dolly's ice-cream-cone party hat: pink top, waffle cone, sprinkles
  b.add(new THREE.CylinderGeometry(0.036, 0.049, 0.05, 10), 0xf2909c, { p: [0, 0.025, 0], pre }, true);
  b.add(new THREE.ConeGeometry(0.036, 0.1, 10, 2), (x, y, z) => ((Math.floor(Math.atan2(x, z) * 3.2 + 40) + Math.floor(y * 90)) & 1 ? 0xdca65a : 0xf3cd7c), { p: [0, 0.1, 0], pre }, true);
  const sprCols = [0xffffff, 0x7fd0c0, 0xf6d45a, 0x8fb4ec, 0xe4605a, 0xb79be0];
  for (let k = 0; k < 8; k++) {
    const a = k * 2.399, y = 0.008 + (k * 0.37 % 1) * 0.036, r = 0.049 - (y / 0.05) * 0.013 + 0.001;
    b.add(new THREE.BoxGeometry(0.0035, 0.0035, 0.011), sprCols[k % sprCols.length], { p: [Math.sin(a) * r, y, Math.cos(a) * r], r: [0, a, (k % 3 - 1) * 0.9], pre, noOl: true }, true);
  }
}

export function buildCat(mat, def) {
  const c = { def, s: def.scale, gait: 0, legs: [], tail: [] };
  const root = new THREE.Group(); RIG = new Rig(root); c.root = root;
  const g = def.girth, idx = def.idx;
  const spineY = 0.185, fz = 0.01;           // spine origin (0, .185, -.09), front/rear groups +0.1 along z: z offsets collapse to +0.01
  const body = new Bake();
  const bp = (x, y, z, sx, sy, sz, amt) => body.add(shag(ell(12, 12, true), amt, idx), furCol, { p: [x, spineY + y, z + fz], s: [sx * g, sy * g, sz] }, true);
  bp(0, 0.01, 0.07, 0.1, 0.095, 0.135, 0.08);
  bp(0, -0.012, -0.04, 0.09, 0.085, 0.13, 0.08);
  bp(0, 0, -0.1, 0.102, 0.098, 0.125, 0.08);
  body.add(shag(ell(9, 7, true), 0.15, idx), furCol, { p: [0, spineY + 0.065, 0.14 + fz], s: [0.064, 0.072, 0.08], r: [-0.6, 0, 0] }, true);
  body.add(shag(ell(10, 8, true), 0.3, idx), furCol, { p: [0, spineY + 0.035, 0.15 + fz], s: [0.088, 0.092, 0.075], r: [-0.35, 0, 0] }, true);   // fluffy ruff on the chest
  mesh(body, mat, root);

  // head
  const hp = RIG.mk(); hp.position.set(0, spineY + 0.09, 0.17 + fz); hp.rotation.order = 'YXZ'; root.add(hp); c.headPivot = hp;
  const head = RIG.mk(); head.scale.setScalar(def.head); hp.add(head);
  {
    const b = new Bake(), ch = def.cheeks;
    const hf = (x, y, z) => furCol(x, y, z);
    b.add(shag(ell(10, 8), 0.06, idx), hf, { p: [0, 0.04, 0.045], s: [0.066, 0.062, 0.066] }, true);
    b.add(shag(ell(10, 6), 0.16, idx), hf, { p: [0, 0.014, 0.058], s: [0.074 * ch * 1.06, 0.046, 0.058] }, true);   // cheeks
    for (const sx of [-1, 1]) b.add(ell(7, 5), (x, y, z) => furCol(x, y, z).multiplyScalar(1.15), { p: [sx * 0.016, 0.006, 0.105], s: [0.022, 0.018, 0.02] }, true);
    b.add(ell(7, 5), (x, y, z) => furCol(x, y, z).multiplyScalar(1.15), { p: [0, -0.011, 0.097], s: [0.019, 0.014, 0.018] }, true);
    b.add(new THREE.SphereGeometry(0.0105, 6, 4), 0x2f2a2d, { p: [0, 0.022, 0.121], s: [1.3, 0.7, 0.9], noOl: true }, true);      // nose
    for (const sx of [-1, 1]) {   // eyes: iris, slit pupil, catchlight
      const ep = [sx * 0.031, 0.046, 0.098], er = [-0.05, sx * 0.32, 0];
      b.add(new THREE.SphereGeometry(0.02, 7, 5), def.eye, { p: ep, r: er, s: [1, 0.88, 0.6], noOl: true }, true);
      b.add(new THREE.SphereGeometry(0.0203, 6, 4), 0x0b0a0c, { p: [ep[0] + sx * 0.0008, ep[1], ep[2] + 0.0025], r: er, s: [0.3, 0.84, 0.6], noOl: true }, true);
      b.add(new THREE.SphereGeometry(0.0042, 4, 3), 0xffffff, { p: [ep[0] + sx * 0.006, ep[1] + 0.007, ep[2] + 0.012], noOl: true }, true);
    }
    for (const sx of [-1, 1]) {   // ears with a pinker inside and light grey tufts (Dolly's are the big ones)
      const pre = new THREE.Matrix4().compose(new THREE.Vector3(sx * 0.039, 0.088, 0.03), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, sx * 0.3, -sx * 0.32)), new THREE.Vector3(1, 1, 1));
      const og = new THREE.ConeGeometry(0.033, 0.068, 4, 1); og.rotateY(Math.PI / 4); og.translate(0, 0.034, 0);
      b.add(og, hf, { s: [1, 1, 0.45], pre }, true);
      const ig = new THREE.ConeGeometry(0.022, 0.048, 4, 1); ig.rotateY(Math.PI / 4); ig.translate(0, 0.024, 0);
      b.add(ig, 0x5a4648, { p: [0, 0.004, 0.008], s: [1, 1, 0.3], pre }, true);
      const ts = def.tufts;
      for (let k = 0; k < 4; k++) {
        const tg = new THREE.ConeGeometry(0.0045 * ts, 0.038 * ts, 3); tg.translate(0, 0.019 * ts, 0);
        b.add(tg, ts >= 1 ? 0xcfcfcf : 0xa9a6a2, { p: [(k - 1.5) * 0.005, 0.008 + (k % 2) * 0.006, 0.014], r: [0.55 + (k % 2) * 0.15, 0, sx * (0.25 + k * 0.12) - 0.1 * sx], pre, noOl: true }, true);
      }
    }
    if (def.name === 'Dolly') {   // she always wears her party hat, slightly tilted, held on by a white elastic under the chin
      makeHatInto(b, new THREE.Matrix4().compose(new THREE.Vector3(0.006, 0.096, 0.028), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0, -0.32)), new THREE.Vector3(1, 1, 1)));
      b.add(new THREE.TorusGeometry(0.084, 0.0018, 3, 9, Math.PI), 0xf7f5f0, { p: [0, 0.05, 0.05], r: [-0.3, 0, Math.PI], noOl: true }, true);
    }
    mesh(b, mat, head);
  }
  // legs: single-piece (thigh, knee, shin, paw), pendulum swing
  const legDefs = [[-0.05, -0.035, 0.12 + fz, 0.08, 0.08, 0.034, 0.026, 0.02, true], [0.05, -0.035, 0.12 + fz, 0.08, 0.08, 0.034, 0.026, 0.02, true],
    [-0.055, -0.015, -0.115 + fz, 0.097, 0.09, 0.047, 0.029, 0.021, false], [0.055, -0.015, -0.115 + fz, 0.097, 0.09, 0.047, 0.029, 0.021, false]];
  for (const [x, y, z, l1, l2, r1a, r1b, r2, front] of legDefs) {
    const hip = RIG.mk(); hip.position.set(x, spineY + y, z); root.add(hip);
    const b = new Bake();
    const rear = front ? 0 : 1, kz = front ? 0 : -0.012 * 1;         // hind legs have a hock: shin slants back
    b.cyl(r1a, r1b, -l1, 0, furCol, [0, 0, 0], 7, { flat: true, r: [rear ? -0.12 : 0, 0, 0] });
    b.sph(r1a, r1a, r1a, furCol, [0, 0, 0], 7, { flat: true });
    b.sph(r1b, r1b, r1b, furCol, [0, -l1, kz], 6, { flat: true });
    b.cyl(r1b * 0.95, r2, -l2, 0, furCol, [0, -l1, kz], 7, { flat: true, r: [rear ? 0.12 : 0, 0, 0] });
    b.sph(r2 * 1.3, r2 * 0.85, r2 * 1.6, (x2, y2, z2) => furCol(x2, y2, z2).multiplyScalar(1.15), [0, -l1 - l2 + 0.002, kz + 0.008 + (rear ? 0.012 : 0)], 7, { flat: true });
    mesh(b, mat, hip);
    c.legs.push({ hip, front });
  }
  // tail: bushy, 10 links in 4 jointed pieces
  const N = 10, segL = 0.031, groups = [[0, 2], [2, 4], [4, 6], [6, 8], [8, 10]];
  let par = RIG.mk(); par.position.set(0, spineY + 0.04, -0.205 + fz); root.add(par);
  groups.forEach(([i0, i1], gi) => {
    const tg = RIG.mk(); if (gi) tg.position.z = -segL * (i0 - groups[gi - 1][0]); par.add(tg);
    const b = new Bake(), tr = 0.031, tt = 0.012, rr = (i) => tr - tt * i / N;
    const rEnd = rr(i1);
    b.cyl(rr(i0), rEnd, -segL * (i1 - i0) / 2, segL * (i1 - i0) / 2, furCol, [0, 0, -segL * (i1 - i0) / 2], 7, { r: [Math.PI / 2, 0, 0], flat: true });
    b.sph(rEnd, rEnd, rEnd * (gi === groups.length - 1 ? 1.3 : 1), furCol, [0, 0, -segL * (i1 - i0)], 7, { flat: true });
    mesh(b, mat, tg);
    c.tail.push(tg); par = tg;
  });
  RIG.finish(mat); root.scale.setScalar(def.scale); c.tris = RIG.tris;
  c.ph = Math.random() * 6;
  return c;
}

// walk/trot: cats.html's 'walk' pose (tail up with a curl at the tip) and a trot gait. speed in m/s (world).
export function animateCat(c, dt, t, speed, lookYaw, air) {
  const s = c.s, amp = 0.62 * Math.min(1, speed / (0.18 * s)), rate = Math.PI * 2 * speed / (0.38 * s);
  c.gait += rate * dt;
  const ph = [0, Math.PI, Math.PI, 0];
  c.legs.forEach((L, i) => {
    const a = air ? (L.front ? 0.5 : -0.6) : Math.sin(c.gait + ph[i]) * amp * (L.front ? 0.85 : 1);
    L.hip.rotation.x = -a;
  });
  const bob = air ? 0 : Math.abs(Math.sin(c.gait)) * 0.008 * Math.min(1, speed / (0.3 * s));
  c.bob = bob;
  c.headPivot.rotation.set(0.05 - (air ? 0.2 : 0), lookYaw + Math.sin(c.gait * 0.5) * 0.04 * Math.min(1, speed), Math.sin(t * 0.7 + c.ph) * 0.05);
  const N = c.tail.length, sway = 0.1, swaySpd = 2.2;
  c.tail.forEach((g, i) => {
    const f = i / (N - 1);
    g.rotation.x = i === 0 ? 1.15 : (i >= 3 ? 0.22 : -0.02);
    g.rotation.y = Math.sin(t * swaySpd - i * 0.8 + c.ph) * sway * (0.25 + f) * 1.3;
  });
}
