// Dolly and Frank in 3D. The rig, fur, poses and Dolly's hat come from playground/cats.html
// (the Menagerie), so these are the same cats. They only have kittenish proportions here.
// One stage (one WebGL canvas) is shared by the whole app and moved from screen to screen.
/* global THREE */
import { outfits } from "./outfits.js";
export function createStage() {
const canvas = document.createElement("canvas");
canvas.className = "cats"; canvas.setAttribute("aria-hidden", "true");
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
catch { return { ok: false, mount() {}, unmount() {}, pose() {}, react() {}, talk() {}, dress() {}, look() {}, snapshot: () => null }; }
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(22, 1, 0.05, 20);
const sky = new THREE.HemisphereLight(0xffffff, 0xc9a9b8, 0.8); scene.add(sky);
const key = new THREE.DirectionalLight(0xfff1dc, 0.75); key.position.set(-1.6, 2.6, 2.4); scene.add(key);
const rimA = new THREE.DirectionalLight(0xbcd4ff, 1.3); rimA.position.set(2.4, 1.8, -1.8); scene.add(rimA);
const rimB = new THREE.DirectionalLight(0xffc4d2, 0.9); rimB.position.set(-2.4, 1.2, -1.6); scene.add(rimB);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function vnoise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  let r = 0;
  for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++)
    r += hash3(ix + dx, iy + dy, iz + dz) * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
  return r;
}
const matCache = new Map();
function M(color, opts) {   // flat-shaded matte material
  const key = color + JSON.stringify(opts || {});
  if (!opts && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.92, metalness: 0, flatShading: true }, opts || {}));
  if (!opts) matCache.set(key, m);
  return m;
}
function canvasTex(w, h, draw) { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t; }
const tmpC = new THREE.Color(), cA = new THREE.Color(), cB = new THREE.Color();
const PAT = {
  black(o, q) {
    const n = vnoise3(q.pc.x * 20, q.pc.y * 20, q.pc.z * 20);
    o.set(0x1d1c20).multiplyScalar(0.9 + n * 0.25);
    if (q.part === "muzzle") o.multiplyScalar(1.15);
  },
};
const PK = ["hipY", "pitch", "roll", "bend", "fOff", "hOff", "up", "yaw", "tailBase", "tailX", "tailTip", "tailY", "sway", "swaySpd", "eye", "ear"];
const BASE = { hipY: 0.19, pitch: 0, roll: 0, bend: 0, fOff: 0.015, hOff: -0.015, up: 0.05, yaw: 0, tailBase: 0.45, tailX: -0.07, tailTip: 0, tailY: 0, sway: 0.16, swaySpd: 1.6, eye: 1, ear: 0, k: 5 };
const POSES = {
  stand:   {},
  walk:    { up: -0.05, tailBase: 1.15, tailX: -0.02, tailTip: 0.3, sway: 0.1, swaySpd: 2.2 },
  run:     { hipY: 0.176, up: 0.05, tailBase: 0.3, tailX: 0.0, sway: 0.12, swaySpd: 5, ear: 0.3, k: 7 },
  sit:     { hipY: 0.075, pitch: 0.8, fOff: 0.0, hOff: 0.1, up: 0.05, tailBase: -0.9, tailX: 0.13, tailY: 0.22, sway: 0.05, swaySpd: 1.0 },
  loaf:    { hipY: 0.08, pitch: 0.06, fOff: -0.04, hOff: 0.05, up: 0.06, tailBase: -0.35, tailX: 0.05, tailY: 0.28, sway: 0.03, swaySpd: 0.8, eye: 0.55, k: 3 },
  sphinx:  { hipY: 0.08, pitch: 0.1, fOff: 0.15, hOff: 0.06, up: 0.12, tailBase: -0.35, tailX: 0.05, tailY: 0.2, sway: 0.04, swaySpd: 0.8, k: 3 },
  curl:    { hipY: 0.065, pitch: 0, roll: 0.4, bend: 0.8, fOff: 0, hOff: 0.03, up: -0.6, yaw: 1.9, tailBase: -1.0, tailX: 0.12, tailY: -0.32, sway: 0.015, swaySpd: 0.6, eye: 0, k: 2 },
  stretch: { hipY: 0.2, pitch: -0.42, fOff: 0.24, hOff: -0.04, up: 0.55, tailBase: 1.35, tailX: -0.05, eye: 0.15, sway: 0.05, k: 4 },
  eat:     { hipY: 0.16, pitch: -0.16, fOff: 0.04, hOff: 0.0, up: -1.05, tailBase: 0.05, tailX: -0.05, sway: 0.14, swaySpd: 1.4, eye: 0.7 },
  crouch:  { hipY: 0.112, pitch: -0.05, fOff: 0.05, hOff: 0.03, up: 0.15, tailBase: 0.05, tailX: 0.02, sway: 0.35, swaySpd: 6, ear: 0.5, k: 8 },
  groom:   { hipY: 0.075, pitch: 0.8, fOff: 0.0, hOff: 0.1, up: -0.4, tailBase: -0.9, tailX: 0.13, tailY: 0.22, sway: 0.05, swaySpd: 1.0, eye: 0.5 },
  knead:   { hipY: 0.135, pitch: 0.32, fOff: 0.05, hOff: 0.07, up: 0.12, tailBase: 0.2, tailX: -0.02, tailTip: 0.3, sway: 0.08, swaySpd: 1.2, eye: 0.3, k: 4 },
  air:     { hipY: 0.182, tailBase: 0.4, tailX: 0, sway: 0.05, k: 10 },
  creep:   { hipY: 0.12, pitch: 0.02, up: -0.3, tailBase: 0.2, tailX: -0.02, sway: 0.08, swaySpd: 2, ear: 0.35, k: 6 },
};
for (const k in POSES) POSES[k] = Object.assign({}, BASE, POSES[k]);
const CAT_DEFS = [
  { name: "Dolly", desc: "Small, fluffy and black, with grey ear tufts and her party hat", scale: 0.8, girth: 0.97, head: 1.1, cheeks: 1.0, eye: 0xe6ad3c, nose: 0x2f2a2d, inner: 0x5a4648, pat: "black", tufts: 1, fluffy: true },
  { name: "Frank", desc: "Fluffy and black, and a big boy", scale: 1.0, girth: 1.1, head: 1.0, cheeks: 1.14, eye: 0xdcb83e, nose: 0x2f2a2d, inner: 0x5a4648, pat: "black", tufts: 0.7, fluffy: true },
];
const EYE = 1.22;
const cats = [], catMeshes = [];
const _w = new THREE.Vector3(), _t = new THREE.Vector3(), _t2 = new THREE.Vector3();
function buildCat(def, idx) {
  const c = { def, name: def.name, s: def.scale, idx, r: 0.14 * def.scale, ph: Math.random() * 6 };
  const root = new THREE.Group(); c.root = root;
  const fur = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: def.pat === "black" ? 0.62 : 0.9, metalness: 0, flatShading: true });
  c.fur = fur;
  const regs = [];
  const part = (geo, parent, owner, name, ex, x, y, z, sx, sy, sz) => {
    const m = new THREE.Mesh(geo, fur); m.position.set(x, y, z); if (sx) m.scale.set(sx, sy, sz);
    m.castShadow = true; m.userData.cat = c; parent.add(m); regs.push({ m, owner, part: name, ex }); catMeshes.push(m); return m;
  };
  const ell = (ws, hs, alongZ) => { const g = new THREE.SphereGeometry(1, ws, hs); if (alongZ) g.rotateX(Math.PI / 2); return g; };
  // long-haired cats: push vertices out by a per-position hash, so the facets turn into tufts (shared vertices move together, no cracks)
  const fl = !!def.fluffy;
  const shag = (geo, amt) => {
    if (!fl) return geo;
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), h = hash3(Math.round(x * 997), Math.round(y * 991), Math.round(z * 983) + idx * 13);
      const k = 1 + amt * (h - 0.25); p.setXYZ(i, x * k, y * k, z * k);
    }
    return geo;
  };

  const spine = new THREE.Group(); spine.position.set(0, 0.185, -0.09); root.add(spine); c.spine = spine;
  const front = new THREE.Group(); front.position.set(0, 0, 0.1); spine.add(front); c.front = front;
  const rear = new THREE.Group(); rear.position.set(0, 0, 0.1); spine.add(rear); c.rear = rear;
  const g = def.girth;
  c.body = [];
  const bodyPart = (parent, x, y, z, sx, sy, sz, belly, name = "body", ws = 12, hs = 12) => {
    const m = part(shag(ell(ws, hs, true), 0.08), parent, root, name, 0, x, y, z, sx * g, sy * g, sz);
    c.body.push({ m, sx: sx * g, sy: sy * g, sz, y, belly }); return m;
  };
  bodyPart(front, 0, 0.01, 0.07, 0.1, 0.095, 0.135, false);
  bodyPart(front, 0, -0.012, -0.04, 0.09, 0.085, 0.13, true);
  bodyPart(rear, 0, 0, -0.1, 0.102, 0.098, 0.125, false);
  const neck = part(shag(ell(9, 7, true), 0.15), front, root, "neck", 0, 0, 0.065, 0.14, 0.064, 0.072, 0.08); neck.rotation.x = -0.6;
  if (fl) {   // a fluffy ruff on the chest
    const ruff = part(shag(ell(10, 8, true), 0.3), front, root, "neck", 0, 0, 0.035, 0.15, 0.088, 0.092, 0.075); ruff.rotation.x = -0.35;
  }

  // head
  const headPivot = new THREE.Group(); headPivot.position.set(0, 0.09, 0.17); headPivot.rotation.order = "YXZ"; front.add(headPivot); c.headPivot = headPivot;
  const head = new THREE.Group(); head.scale.setScalar(def.head * 1.3); headPivot.add(head); c.head = head;
  const ch = def.cheeks;
  part(shag(ell(10, 8), 0.06), head, head, "head", 0, 0, 0.04, 0.045, 0.066, 0.062, 0.066);
  part(shag(ell(10, 6), 0.16), head, head, "head", 0, 0, 0.014, 0.058, 0.074 * ch * (fl ? 1.06 : 1), 0.046, 0.058);
  for (const sx of [-1, 1]) part(ell(7, 5), head, head, "muzzle", 0, sx * 0.016, 0.006, 0.105, 0.022, 0.018, 0.02);
  part(ell(7, 5), head, head, "muzzle", 0, 0, -0.011, 0.097, 0.019, 0.014, 0.018);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 6, 4), M(def.nose)); nose.position.set(0, 0.022, 0.121); nose.scale.set(1.3, 0.7, 0.9); head.add(nose);
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4), M(0xe07a84)); tongue.position.set(0, -0.004, 0.115); tongue.scale.set(0.011, 0.004, 0.016); tongue.visible = false; head.add(tongue); c.tongue = tongue;
  // eyes: iris, slit pupil, a catchlight; they squash shut for blinks
  c.irisMat = new THREE.MeshStandardMaterial({ color: def.eye, emissive: def.eye, emissiveIntensity: 0.25, roughness: 0.35, flatShading: true });
  c.eyeCol = new THREE.Color(def.eye);
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0b0a0c, roughness: 0.25, flatShading: true });
  c.eyes = []; c.pupils = [];
  for (const sx of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(sx * 0.031, 0.046, 0.098); e.rotation.set(-0.05, sx * 0.32, 0); e.scale.set(EYE, EYE, EYE); head.add(e);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.02, 18, 12), c.irisMat); iris.scale.set(1, 0.88, 0.6); e.add(iris);
    const pup = new THREE.Mesh(new THREE.SphereGeometry(0.0203, 18, 12), pupilMat); pup.position.z = 0.0025; pup.scale.set(0.3, 0.84, 0.6); e.add(pup);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 5, 4), new THREE.MeshBasicMaterial({ color: 0xffffff })); hl.position.set(sx * 0.006, 0.007, 0.012); e.add(hl);
    c.eyes.push(e); c.pupils.push(pup); (c.hls = c.hls || []).push(hl);
    iris.userData.cat = c; catMeshes.push(iris);
  }
  // ears
  c.ears = [];
  const innerMat = M(def.inner);
  for (const sx of [-1, 1]) {
    const eg = new THREE.Group(); eg.position.set(sx * 0.039, 0.088, 0.03); eg.rotation.set(-0.12, sx * 0.3, -sx * 0.32); head.add(eg);
    const og = new THREE.ConeGeometry(0.033, 0.068, 4, 1); og.rotateY(Math.PI / 4); og.translate(0, 0.034, 0);
    part(og, eg, head, "ear", 0, 0, 0, 0, 1, 1, 0.45);
    const ig = new THREE.ConeGeometry(0.022, 0.048, 4, 1); ig.rotateY(Math.PI / 4); ig.translate(0, 0.024, 0);
    const inner = new THREE.Mesh(ig, innerMat); inner.position.set(0, 0.004, 0.008); inner.scale.z = 0.3; eg.add(inner);
    if (def.tufts) {   // light grey tufts of hair poking out of the ears (Dolly's are the big ones)
      const tm = M(def.tufts >= 1 ? 0xcfcfcf : 0xa9a6a2), ts = def.tufts;
      for (let k = 0; k < 4; k++) {
        const tg = new THREE.ConeGeometry(0.0045 * ts, 0.038 * ts, 3); tg.translate(0, 0.019 * ts, 0);
        const tf = new THREE.Mesh(tg, tm); tf.position.set((k - 1.5) * 0.005, 0.008 + (k % 2) * 0.006, 0.014);
        tf.rotation.set(0.55 + (k % 2) * 0.15, 0, sx * (0.25 + k * 0.12) - 0.1 * sx); eg.add(tf);
      }
    }
    c.ears.push({ g: eg, rx: -0.12, ry: sx * 0.3, rz: -sx * 0.32, sx, tw: 0 });
  }
  // whiskers
  {
    const pts = [];
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) pts.push(sx * 0.024, 0.008, 0.112, sx * 0.105, 0.016 - k * 0.013, 0.095 - k * 0.01);
    const wg = new THREE.BufferGeometry(); wg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const darkW = def.name === "Dolly" || def.name === "Frank";   // the two black cats have black whiskers
    head.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: darkW ? 0x0c0b0d : 0xf6f2ea, transparent: true, opacity: darkW ? 0.9 : 0.75 })));
  }
  // legs: two-bone, solved per frame so paws stay on the ground
  c.legs = [];
  const makeLeg = (parent, x, y, z, L1, L2, r1a, r1b, r2, s, isFront, ph, runPh) => {
    const hip = new THREE.Group(); hip.position.set(x, y, z); parent.add(hip);
    const tg = new THREE.CylinderGeometry(r1a, r1b, L1, 7, 4); tg.translate(0, -L1 / 2, 0);
    part(tg, hip, hip, "leg", isFront ? 1 : 0, 0, 0, 0);
    part(ell(7, 5), hip, hip, "leg", isFront ? 1 : 0, 0, 0, 0, r1a, r1a, r1a);
    const knee = new THREE.Group(); knee.position.y = -L1; hip.add(knee);
    part(ell(6, 5), knee, hip, "leg", isFront ? 1 : 0, 0, 0, 0, r1b, r1b, r1b);
    const sg = new THREE.CylinderGeometry(r1b * 0.95, r2, L2, 7, 4); sg.translate(0, -L2 / 2, 0);
    part(sg, knee, hip, "leg", isFront ? 1 : 0, 0, 0, 0);
    const paw = new THREE.Group(); paw.position.y = -L2; knee.add(paw);
    part(ell(7, 5), paw, hip, "paw", isFront ? 1 : 0, 0, 0.002, 0.008, r2 * 1.3, r2 * 0.85, r2 * 1.6);
    const leg = { hip, knee, paw, L1, L2, s, front: isFront, x, y, z, parent, ph, runPh };
    c.legs.push(leg); return leg;
  };
  makeLeg(front, -0.05, -0.035, 0.12, 0.08, 0.08, 0.034, 0.026, 0.02, -1, true, 0.25, 0.0);
  makeLeg(front, 0.05, -0.035, 0.12, 0.08, 0.08, 0.034, 0.026, 0.02, -1, true, 0.75, 0.12);
  makeLeg(rear, -0.055, -0.015, -0.115, 0.097, 0.09, 0.047, 0.029, 0.021, 1, false, 0.0, 0.5);
  makeLeg(rear, 0.055, -0.015, -0.115, 0.097, 0.09, 0.047, 0.029, 0.021, 1, false, 0.5, 0.62);
  // tail: a chain of segments
  c.tail = [];
  const tailRoot = new THREE.Group(); tailRoot.position.set(0, 0.04, -0.205); rear.add(tailRoot); c.tailRoot = tailRoot;
  let par = tailRoot; const N = 10, segL = 0.031;
  for (let i = 0; i < N; i++) {
    const sg = new THREE.Group(); if (i > 0) sg.position.z = -segL; par.add(sg);
    const tr = fl ? 0.03 : 0.021, tt = fl ? 0.006 : 0.008;   // long-haired cats get a bushy tail
    const r0 = tr - tt * i / N, r1 = tr - tt * (i + 1) / N;
    const cg = new THREE.CylinderGeometry(r1, r0, segL, 6, 1); cg.rotateX(-Math.PI / 2); cg.translate(0, 0, -segL / 2);
    part(cg, sg, root, "tail", (i + 0.5) / N, 0, 0, 0);
    part(shag(ell(7, 5), 0.16), sg, root, "tail", i / N, 0, 0, 0, r0 * (fl ? 1.22 : 1), r0 * (fl ? 1.22 : 1), r0 * (fl ? 1.5 : 1));
    if (i === N - 1) part(ell(6, 4), sg, root, "tail", 1, 0, 0, -segL, r1, r1, r1);
    c.tail.push(sg); par = sg;
  }

  // paint the markings in the rest pose, one colour per triangle
  root.updateMatrixWorld(true);
  const Mc = new THREE.Matrix4(), Mo = new THREE.Matrix4(), Nc = new THREE.Matrix3(), No = new THREE.Matrix3(), inv = new THREE.Matrix4();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), cen = new THREE.Vector3(), nrm = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const q = { pc: new THREE.Vector3(), nc: new THREE.Vector3(), pl: new THREE.Vector3(), nl: new THREE.Vector3(), part: "", ex: 0 };
  const col = new THREE.Color();
  for (const r of regs) {
    let geo = r.m.geometry; if (geo.index) { geo = geo.toNonIndexed(); r.m.geometry = geo; }
    Mc.copy(r.m.matrixWorld); Mo.multiplyMatrices(inv.copy(r.owner.matrixWorld).invert(), r.m.matrixWorld);
    Nc.getNormalMatrix(Mc); No.getNormalMatrix(Mo);
    const p = geo.attributes.position, colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); d.fromBufferAttribute(p, i + 2);
      cen.copy(a).add(b).add(d).multiplyScalar(1 / 3);
      e1.subVectors(b, a); e2.subVectors(d, a); nrm.crossVectors(e1, e2).normalize();
      q.pc.copy(cen).applyMatrix4(Mc); q.nc.copy(nrm).applyMatrix3(Nc).normalize();
      q.pl.copy(cen).applyMatrix4(Mo); q.nl.copy(nrm).applyMatrix3(No).normalize();
      q.part = r.part; q.ex = r.ex;
      PAT[def.pat](col, q);
      for (let k = 0; k < 3; k++) { colors[(i + k) * 3] = col.r; colors[(i + k) * 3 + 1] = col.g; colors[(i + k) * 3 + 2] = col.b; }
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
  }
  root.scale.setScalar(def.scale);
  scene.add(root);
  c.P = Object.assign({}, POSES.sit); c.T = Object.assign({}, POSES.sit); c.side = 1;
  c.lookYaw = 0; c.lookUp = 0; c.lookTY = 0; c.lookTU = 0; c.lookT = rand(1, 3); c.tilt = 0; c.tiltT = 0;
  c.blinkT = rand(1, 4); c.blink = 0; c.earT = rand(2, 6); c.pupilW = 0.6; c.pupilT = 0.6;
  c.pos = new THREE.Vector3(); c.heading = 0; c.fx = null; c.fxT = 0; c.talkT = 0; c.extras = {};
  cats.push(c);
  return c;
}

function solveLeg(c, leg, target, pitch) {
  _t.copy(target); c.root.localToWorld(_t); leg.parent.worldToLocal(_t);
  let dy = _t.y - leg.y, dz = _t.z - leg.z;
  const L1 = leg.L1, L2 = leg.L2, Lmax = L1 + L2 - 0.002, Lmin = 0.035;
  let dd = Math.hypot(dy, dz);
  if (dd < 1e-5) { dy = -Lmin; dz = 0; dd = Lmin; }
  if (dd > Lmax) { dy *= Lmax / dd; dz *= Lmax / dd; dd = Lmax; }
  if (dd < Lmin) { dy *= Lmin / dd; dz *= Lmin / dd; dd = Lmin; }
  const aT = Math.atan2(dz, -dy);
  const alpha = Math.acos(clamp((L1 * L1 + dd * dd - L2 * L2) / (2 * L1 * dd), -1, 1));
  const beta = Math.acos(clamp((L1 * L1 + L2 * L2 - dd * dd) / (2 * L1 * L2), -1, 1));
  leg.hip.rotation.x = -(aT + leg.s * alpha);
  leg.knee.rotation.x = leg.s * (Math.PI - beta);
  leg.paw.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x) + pitch;
}
const waffleTex = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = "#dca65a"; g.fillRect(0, 0, w, h);
  g.strokeStyle = "#f3cd7c"; g.lineWidth = 3;
  for (let k = -w; k < 2 * w; k += 22) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + h * 0.6, h); g.stroke(); g.beginPath(); g.moveTo(k, h); g.lineTo(k + h * 0.6, 0); g.stroke(); }
});
waffleTex.wrapS = waffleTex.wrapT = THREE.RepeatWrapping; waffleTex.repeat.set(2, 1);
function makeHat() {
  const g = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.049, 0.05, 10), M(0xf2909c)); band.position.y = 0.025; g.add(band);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.1, 10, 2), new THREE.MeshStandardMaterial({ map: waffleTex, roughness: 0.6, metalness: 0.1, flatShading: true }));
  cone.position.y = 0.1; g.add(cone);
  const sprCols = [0xffffff, 0x7fd0c0, 0xf6d45a, 0x8fb4ec, 0xe4605a, 0xb79be0];
  for (let k = 0; k < 16; k++) {
    const a = k * 2.399, y = 0.008 + (k * 0.37 % 1) * 0.036, r = 0.049 - (y / 0.05) * 0.013 + 0.001;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.0035, 0.011), M(sprCols[k % sprCols.length]));
    sp.position.set(Math.sin(a) * r, y, Math.cos(a) * r); sp.rotation.set(0, a, (k % 3 - 1) * 0.9); g.add(sp);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
const cat = { dolly: buildCat(CAT_DEFS[0], 0), frank: buildCat(CAT_DEFS[1], 1) };

// ---- clothes -------------------------------------------------------
const mesh = (g, m, x, y, z, parent) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); parent.add(o); return o; };
const onHead = (g, y = 0.096, tilt = 0.08) => { g.position.set(0, y, 0.028); g.rotation.set(-0.15, 0, tilt); return [g, "head"]; };
const WEAR = {
  cone() { const g = makeHat(); g.position.set(0.006, 0.096, 0.028); g.rotation.set(-0.18, 0, -0.32); return [g, "head"]; },   // Dolly's own ice-cream hat
  glitter() {   // New Year: a gold party hat with a star on top
    const g = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: 0xf2c33d, roughness: 0.3, metalness: 0.4, flatShading: true });
    mesh(new THREE.ConeGeometry(0.042, 0.115, 12, 1), M(0x5b4bb0), 0, 0.057, 0, g); const rim = mesh(new THREE.TorusGeometry(0.041, 0.006, 5, 16), gold, 0, 0.003, 0, g); rim.rotation.x = Math.PI / 2;
    for (let i = 0; i < 14; i++) { const a = i * 2.4, y = 0.014 + (i / 14) * 0.08, r = 0.042 * (1 - y / 0.115) + 0.002; mesh(new THREE.IcosahedronGeometry(0.0042, 0), i % 2 ? gold : M(0xffffff), Math.sin(a) * r, y, Math.cos(a) * r, g); }
    for (let i = 0; i < 3; i++) { const p = mesh(new THREE.OctahedronGeometry(0.016, 0), gold, 0, 0.12, 0, g); p.scale.set(0.35, 1, 0.35); p.rotation.z = i * Math.PI / 3; } return onHead(g);
  },
  bunny() {   // Easter
    const g = new THREE.Group(), w = M(0xffffff), p = M(0xf5a9ba), band = mesh(new THREE.TorusGeometry(0.052, 0.005, 5, 18, Math.PI), w, 0, -0.012, 0, g); band.scale.y = 0.5;
    for (const s of [-1, 1]) { const e = new THREE.Group(); e.position.set(s * 0.02, 0.012, 0); e.rotation.z = -s * 0.2; g.add(e); mesh(new THREE.SphereGeometry(1, 8, 7), w, 0, 0.05, 0, e).scale.set(0.017, 0.056, 0.009); mesh(new THREE.SphereGeometry(1, 8, 7), p, 0, 0.048, 0.005, e).scale.set(0.009, 0.042, 0.007); } return onHead(g, 0.1, 0);
  },
  witch() {   // Halloween
    const g = new THREE.Group(), m = M(0x5a3b8c); mesh(new THREE.CylinderGeometry(0.077, 0.08, 0.007, 16), m, 0, 0.004, 0, g); mesh(new THREE.CylinderGeometry(0.02, 0.043, 0.065, 12), m, 0, 0.037, 0, g);
    const tip = mesh(new THREE.ConeGeometry(0.02, 0.055, 10), m, 0.009, 0.092, 0, g); tip.rotation.z = -0.4; mesh(new THREE.CylinderGeometry(0.0405, 0.0445, 0.014, 12), M(0xf08a24), 0, 0.016, 0, g); mesh(new THREE.BoxGeometry(0.018, 0.015, 0.005), M(0xf7c23f), 0, 0.016, 0.044, g); return onHead(g);
  },
  pumpkin() {
    const g = new THREE.Group(), m = M(0xf08a24); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; mesh(new THREE.SphereGeometry(1, 7, 6), m, Math.sin(a) * 0.025, 0.026, Math.cos(a) * 0.025, g).scale.set(0.024, 0.031, 0.024); }
    const stem = mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.026, 6), M(0x4f8a45), 0.002, 0.066, 0, g); stem.rotation.z = -0.25; const l = mesh(new THREE.OctahedronGeometry(0.014, 0), M(0x5fa653), 0.02, 0.06, 0.006, g); l.scale.set(1.2, 0.25, 0.8); return onHead(g);
  },
  pilgrim() {   // Thanksgiving
    const g = new THREE.Group(), m = M(0x5b3b2a); mesh(new THREE.CylinderGeometry(0.074, 0.076, 0.007, 16), m, 0, 0.004, 0, g); mesh(new THREE.CylinderGeometry(0.034, 0.045, 0.066, 12), m, 0, 0.037, 0, g); mesh(new THREE.CylinderGeometry(0.0435, 0.0465, 0.015, 12), M(0xf4ead9), 0, 0.016, 0, g); mesh(new THREE.BoxGeometry(0.02, 0.018, 0.005), M(0xf7c23f), 0, 0.017, 0.046, g); return onHead(g);
  },
  leafcrown() {
    const g = new THREE.Group(), c = [0xd9531e, 0xf0a02c, 0xb5342c, 0xe0b13a]; const ring = mesh(new THREE.TorusGeometry(0.046, 0.005, 5, 18), M(0x7a5233), 0, 0.004, 0, g); ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, l = mesh(new THREE.OctahedronGeometry(0.018, 0), M(c[i % 4]), Math.sin(a) * 0.05, 0.018, Math.cos(a) * 0.05, g); l.scale.set(0.75, 1.75, 0.4); l.rotation.set(0.35, a, (i % 2 ? 1 : -1) * 0.45, "YXZ"); } return onHead(g);
  },
  swiss() {   // 1 August: a red neckerchief with the white cross
    const g = new THREE.Group(), r = M(0xd8232a), w = M(0xffffff), tri = mesh(new THREE.CylinderGeometry(0.001, 0.062, 0.078, 4, 1), r, 0, -0.03, 0, g); tri.rotation.set(Math.PI, 0, 0); tri.scale.z = 0.3;
    const roll = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 7), r, 0, 0.012, -0.004, g); roll.rotation.z = Math.PI / 2;
    mesh(new THREE.BoxGeometry(0.036, 0.012, 0.01), w, 0, -0.016, 0.018, g); mesh(new THREE.BoxGeometry(0.012, 0.036, 0.01), w, 0, -0.016, 0.018, g); g.position.set(0, -0.042, 0.088); g.rotation.x = -0.12; return [g, "head"];
  },
  santa() {
    const g = new THREE.Group();
    const band = mesh(new THREE.TorusGeometry(0.044, 0.013, 6, 14), M(0xffffff), 0, 0.006, 0, g); band.rotation.x = Math.PI / 2;
    mesh(new THREE.ConeGeometry(0.043, 0.075, 12, 1), M(0xd8364a), 0, 0.045, 0, g);
    const tip = mesh(new THREE.ConeGeometry(0.02, 0.06, 10, 1), M(0xd8364a), 0.022, 0.078, 0, g); tip.rotation.z = -1.25;
    mesh(new THREE.IcosahedronGeometry(0.015, 1), M(0xffffff), 0.054, 0.082, 0, g);
    g.position.set(0, 0.098, 0.028); g.rotation.set(-0.16, 0, 0.1); return [g, "head"];
  },
  crown() {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xf2c33d, roughness: 0.35, metalness: 0.35, flatShading: true });
    mesh(new THREE.CylinderGeometry(0.043, 0.039, 0.024, 12, 1, true), Object.assign(m.clone(), { side: THREE.DoubleSide }), 0, 0.012, 0, g);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; mesh(new THREE.ConeGeometry(0.012, 0.03, 4), m, Math.sin(a) * 0.041, 0.036, Math.cos(a) * 0.041, g); mesh(new THREE.IcosahedronGeometry(0.0055, 0), M([0xe4605a, 0x7fd0c0, 0x8fb4ec][i % 3]), Math.sin(a) * 0.043, 0.054, Math.cos(a) * 0.043, g); }
    g.position.set(0, 0.098, 0.026); g.rotation.set(-0.14, 0, 0.08); return [g, "head"];
  },
  beanie() {
    const g = new THREE.Group();
    const cap = mesh(new THREE.SphereGeometry(0.052, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(0x4f86c6), 0, 0.006, 0, g); cap.scale.y = 0.95;
    const b = mesh(new THREE.TorusGeometry(0.05, 0.01, 6, 14), M(0xf6d45a), 0, 0.008, 0, g); b.rotation.x = Math.PI / 2;
    mesh(new THREE.IcosahedronGeometry(0.016, 1), M(0xf6d45a), 0, 0.064, 0, g);
    g.position.set(0, 0.09, 0.028); g.rotation.set(-0.14, 0, 0.06); return [g, "head"];
  },
  bow() {
    const g = new THREE.Group(), m = M(0xe4475f);
    for (const s of [-1, 1]) { const w = mesh(new THREE.ConeGeometry(0.02, 0.034, 5), m, s * 0.02, 0, 0, g); w.rotation.z = s * Math.PI / 2; w.scale.z = 0.55; }
    mesh(new THREE.IcosahedronGeometry(0.0095, 1), m, 0, 0, 0.003, g);
    g.position.set(0, -0.035, 0.098); return [g, "head"];
  },
  scarf() {
    const g = new THREE.Group(), m = M(0x2fa58e);
    mesh(new THREE.TorusGeometry(0.076, 0.021, 7, 18), m, 0, 0, 0, g).scale.set(1.08, 1.12, 1.3);
    const knot = mesh(new THREE.IcosahedronGeometry(0.024, 0), m, 0.045, -0.075, 0.02, g); knot.scale.set(1, 1, 0.8);
    const t = mesh(new THREE.BoxGeometry(0.034, 0.08, 0.014), m, 0.055, -0.115, 0.006, g); t.rotation.set(0.3, 0, 0.2);
    g.position.set(0, 0.05, 0.145); g.rotation.x = -0.75; return [g, "front"];
  },
};
// the themed outfits, placed for a cat's head
for (const [id, make] of Object.entries(outfits(THREE, M, mesh))) WEAR[id] = () => {
  const [g, slot] = make(); if (slot === "hat") return onHead(g, 0.096);
  if (slot === "eyes") { g.position.set(0, 0.043, 0.122); return [g, "head"]; }
  g.position.set(0, -0.042, 0.088); g.rotation.x = -0.12; return [g, "head"];
};
const SLOT = { bow: "neck", swiss: "neck", scarf: "scarf", shades: "eyes" };
for (const [id, make] of Object.entries(outfits(THREE, M, mesh))) SLOT[id] ||= make()[1];
function dressDog() {   // the same clothes, moved to where Rigby's head and neck are
  if (!dog.root) return; for (const g of dog.extras || []) g.parent.remove(g);
  dog.extras = (dog.wear || []).filter((id) => WEAR[id]).map((id) => {
    const [g] = WEAR[id](), slot = SLOT[id] || "hat"; g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    if (slot === "hat") { g.position.set(0, 0.062, -0.005); g.rotation.set(-0.1, 0, id === "cone" ? -0.2 : 0.06); g.scale.setScalar(1.3); dog.head.add(g); }
    else if (slot === "eyes") { g.position.set(0, 0.024, 0.098); g.rotation.set(0, 0, 0); g.scale.setScalar(1.3); dog.head.add(g); }
    else if (slot === "scarf") { g.position.set(0, 0.7, 0.262); g.rotation.set(-1.25, 0, 0); g.scale.setScalar(1.12); dog.root.add(g); }
    else { g.position.set(0, 0.655, 0.375); g.rotation.set(-0.28, 0, 0); g.scale.setScalar(id === "bow" ? 1.9 : 1.55); dog.root.add(g); }
    return g;
  });
}
function happyFace(c, { closed = false, tongue = false } = {}) {   // for portraits: a smile, big pupils or ^ ^ eyes
  const g = new THREE.Group(); c.head.add(g); c.happy = { closed, tongue, g };
  const smile = new THREE.MeshBasicMaterial({ color: 0xf7a3b2 });
  for (const s of [-1, 1]) {
    const m = mesh(new THREE.TorusGeometry(0.0125, 0.0022, 5, 14, Math.PI * 0.9), smile, s * 0.0122, 0.0065, 0.124, g); m.rotation.set(-0.1, s * 0.3, Math.PI + 0.16);
    if (closed) { const e = mesh(new THREE.TorusGeometry(0.0165, 0.0036, 6, 16, Math.PI), new THREE.MeshBasicMaterial({ color: 0xf3c33c }), s * 0.031, 0.042, 0.11, g); e.rotation.set(-0.05, s * 0.32, 0); }
  }
  if (tongue) mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf0708a }), 0, -0.009, 0.119, g).scale.set(0.0085, 0.011, 0.005);
}
function dress(name, items) {
  if (name === "rigby") { dog.wear = items; dressDog(); return draw(0); }
  const c = cat[name];
  for (const k in c.extras) c.extras[k].parent.remove(c.extras[k]);
  c.extras = {};
  for (const id of items) if (WEAR[id]) { const [g, on] = WEAR[id](); c[on].add(g); c.extras[id] = g; }
  draw(0);
}

// ---- soft contact shadows ------------------------------------------
const shTex = canvasTex(64, 64, (g, w, h) => { const r = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); r.addColorStop(0, "rgba(40,20,40,.42)"); r.addColorStop(0.6, "rgba(40,20,40,.2)"); r.addColorStop(1, "rgba(40,20,40,0)"); g.fillStyle = r; g.fillRect(0, 0, w, h); });
for (const n in cat) {
  const c = cat[n], s = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.5), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
  s.rotation.x = -Math.PI / 2; s.position.y = 0.002; s.scale.setScalar(c.s); scene.add(s); c.shadow = s;
}

// ---- animation -----------------------------------------------------
function setPose(c, name) { const b = POSES[name] || POSES.sit; for (const k of PK) c.T[k] = b[k]; c.T.k = b.k; c.T.yaw *= c.side; c.T.tailY *= c.side; c.T.bend *= c.side; c.T.roll *= c.side; c.poseName = name; }
function update(c, dt, t) {
  const P = c.P, T = c.T, k = 1 - Math.exp(-dt * T.k);
  for (const key of PK) P[key] += (T[key] - P[key]) * k;
  // reactions: joy (hops), sad (droops), yes (nod)
  let hop = 0, up = 0, ear = P.ear, eye = P.eye, sq = 1, wig = 0;
  if (c.fx) {
    c.fxT += dt; const f = c.fxT;
    if (c.fx === "joy") { hop = Math.abs(Math.sin(f * 7)) * 0.07 * Math.max(0, 1 - f / 1.35); wig = Math.sin(f * 14) * 0.12 * Math.max(0, 1 - f / 1.35); up = 0.18; sq = 1 + Math.sin(f * 14) * 0.03; if (f > 1.35) c.fx = null; }
    else if (c.fx === "sad") { const a = smooth(0, 0.25, f) * smooth(2, 1.5, f); up = -0.42 * a; ear += 0.9 * a; eye *= 1 - 0.45 * a; if (f > 2) c.fx = null; }
    else if (c.fx === "yes") { up = Math.sin(f * 11) * 0.16 * Math.max(0, 1 - f / 0.9); if (f > 0.9) c.fx = null; }
  }
  const talking = c.talkT > 0; if (talking) { c.talkT -= dt; up += 0.05 + Math.sin(t * 13) * 0.045; }
  c.tongue.visible = talking && Math.sin(t * 17) > -0.1;
  c.root.position.copy(c.pos); c.root.position.y += hop; c.root.rotation.y = c.heading + wig;
  c.root.scale.set(c.s / Math.sqrt(sq), c.s * sq, c.s / Math.sqrt(sq));
  c.shadow.position.set(c.pos.x, 0.002, c.pos.z + 0.03); c.shadow.material.opacity = 1 - hop * 6;
  const pitch = P.pitch;
  c.spine.position.y = P.hipY; c.spine.rotation.set(-pitch, 0, P.roll);
  c.front.rotation.y = P.bend; c.rear.rotation.y = -P.bend * 0.85;
  const br = 1 + Math.sin(t * 2.7 + c.ph) * 0.016;
  for (const b of c.body) b.m.scale.set(b.sx, b.sy * br, b.sz);
  if ((c.lookT -= dt) < 0) {
    c.lookT = rand(1.6, 4.5); const r = Math.random();
    if (r < 0.55) { c.lookTY = 0; c.lookTU = 0; } else { c.lookTY = rand(-0.55, 0.55); c.lookTU = rand(-0.1, 0.16); }
    c.tiltT = Math.random() < 0.4 ? rand(-0.26, 0.26) : 0; c.pupilT = Math.random() < 0.75 ? 0.62 : 0.34;
  }
  const busy = talking || c.fx, ly = c.focus != null ? c.focus : busy ? 0 : c.lookTY, lu = busy ? 0 : c.lookTU;
  c.lookYaw += (ly - c.heading * (busy || c.lookTY === 0 ? 0.75 : 0) - c.lookYaw) * Math.min(1, dt * 5);
  c.lookUp += (lu - c.lookUp) * Math.min(1, dt * 5); c.tilt += (c.tiltT - c.tilt) * Math.min(1, dt * 3);
  const lying = smooth(0.1, 0.07, P.hipY) * smooth(0.5, 0.2, pitch);
  c.headPivot.position.y = 0.09 - 0.03 * lying;
  c.headPivot.rotation.set(pitch - (P.up + c.lookUp + up), P.yaw + c.lookYaw - P.bend, c.tilt - P.roll * 0.6);
  if ((c.blinkT -= dt) < 0) { c.blink = 0.15; c.blinkT = rand(2.2, 6); }
  c.blink = Math.max(0, c.blink - dt);
  const open = eye * (c.blink > 0 ? 0.08 : 1);
  for (const e of c.eyes) e.scale.y = Math.max(0.07, open) * EYE;
  for (const h of c.hls) h.visible = open > 0.3;
  if (c.happy) { for (const e of c.eyes) e.visible = !c.happy.closed; for (const h of c.hls) h.scale.setScalar(1.7); c.pupilW = 0.8; }
  for (const k in c.extras) if (c.extras[k].userData.spin) c.extras[k].userData.spin.rotation.y = t * 7;
  c.irisMat.color.copy(c.eyeCol).lerp(tmpC.set(0x2a2322), smooth(0.35, 0.08, open));
  c.irisMat.emissiveIntensity = 0.35 * smooth(0.1, 0.5, open);
  c.pupilW += ((c.fx === "joy" ? 0.9 : c.pupilT) - c.pupilW) * Math.min(1, dt * 4);
  for (const p of c.pupils) p.scale.x = c.pupilW;
  if ((c.earT -= dt) < 0) { c.earT = rand(2, 7); pick(c.ears).tw = 1; }
  for (const e of c.ears) { e.tw = Math.max(0, e.tw - dt * 5); e.g.rotation.set(e.rx - ear * 0.5 - e.tw * 0.45, e.ry + e.sx * ear * 0.3, e.rz - e.sx * ear * 0.5); }
  const N = c.tail.length;
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1), sg = c.tail[i];
    sg.rotation.x = (i === 0 ? P.tailBase : P.tailX) + (i >= N - 3 ? P.tailTip : 0);
    sg.rotation.y = (i === 0 ? 0 : P.tailY) + Math.sin(t * P.swaySpd - i * 0.55 + c.ph) * P.sway * (0.25 + f);
  }
  c.root.updateMatrixWorld(true);
  // sitting or lying, the tail rests on the floor: each link is turned up or down until its end touches it
  const rest = 0.032 * c.s + hop;
  if (P.tailBase < 0) for (const sg of c.tail) for (let n = 0; n < 30; n++) {
    _t.set(0, 0, -0.031); sg.localToWorld(_t); const off = rest - _t.y; if (Math.abs(off) < 0.0015) break;
    const turn = clamp(off / (0.031 * c.s), -0.3, 0.3) * 0.6; if (Math.abs(sg.rotation.x + turn) > 1.5) break; sg.rotation.x += turn; sg.updateMatrixWorld(true);
  }
  for (const leg of c.legs) {
    leg.hip.getWorldPosition(_w); c.root.worldToLocal(_w);
    solveLeg(c, leg, _t2.set(_w.x, 0.016, _w.z + (leg.front ? P.fOff : P.hOff)), pitch);
  }
}

// ---- Rigby, the Rhodesian Ridgeback from the Menagerie. Built the first time he's needed; here he sits, wags and talks.
const mk = (geo, mat, parent, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); parent.add(m); return m; };
const DOG_SIT = { hipY: 0.205, pitch: 0.78, fl: 0.02, fk: 0, hl: -0.5, hk: 2.95, head: 0.36, tail: 1.06 };
const dog = { meshes: [], wag: 0, talkT: 0, pos: new THREE.Vector3(0, 0, -0.18), heading: 0.42 };
function rbox(w, h, d, r, seg = 2) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg), p = g.attributes.position;
  const hw = w / 2 - r, hh = h / 2 - r, hd = d / 2 - r, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(clamp(v.x, -hw, hw), clamp(v.y, -hh, hh), clamp(v.z, -hd, hd));
    v.sub(c); if (v.lengthSq() > 0) v.setLength(r); v.add(c); p.setXYZ(i, v.x, v.y, v.z);
  }
  const ng = g.toNonIndexed(); ng.computeVertexNormals(); return ng;
}
function paintedBlob(sx, sy, sz, col, parent, x, y, z, seg) {
  const g = new THREE.SphereGeometry(1, seg, Math.max(6, seg - 2)).toNonIndexed(), p = g.attributes.position, cols = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, cz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, l = Math.hypot(cx, cy, cz) || 1;
    c.set(col(cx / l, cy / l, cz / l)); for (let k = 0; k < 3; k++) cols.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3)); g.computeVertexNormals();
  const m = mk(g, dog.vmat, parent, x, y, z); m.scale.set(sx, sy, sz); dog.meshes.push(m); return m;
}
function buildDog() {
  const COAT = 0xc07d45, BELLY = 0xd49c66, DARK = 0x4b2f20, EAR = 0x86522e, RIDGE = 0x7c4523, CROWN = 0x67381b, WHITE = 0xf1e6d6, NOSE = 0x1d1917;
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0, flatShading: true });
  const coat = mat(COAT), belly = mat(BELLY), dark = mat(DARK), ear = mat(EAR), nose = mat(NOSE), tongueM = mat(0xd9737c), eyeM = mat(0x241a14);
  dog.vmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, flatShading: true });
  const reg = (m) => { dog.meshes.push(m); return m; };
  const blob = (sx, sy, sz, m, parent, x, y, z, seg = 9) => { const o = reg(mk(new THREE.SphereGeometry(1, seg, Math.max(6, seg - 2)), m, parent, x, y, z)); o.scale.set(sx, sy, sz); return o; };
  const cyl = (r0, r1, h, m, parent, x, y, z, seg = 7) => reg(mk(new THREE.CylinderGeometry(r0, r1, h, seg), m, parent, x, y, z));
  const root = new THREE.Group(); dog.root = root;
  const hip = new THREE.Group(); root.add(hip); dog.hip = hip;                       // everything hangs off the hips, so he can sit
  // two halves that can bend towards each other (curling up), hinged in the middle of the back at z = 0.2;
  // the head sits on a neck hinged at the shoulders, so it can go down to the floor
  const MID = 0.2, rear = new THREE.Group(), front = new THREE.Group(); rear.position.z = MID; front.position.z = MID; hip.add(rear, front); dog.rear = rear; dog.front = front;
  dog.haunch = blob(0.125, 0.14, 0.16, coat, rear, 0, 0.0, -MID);                     // haunches
  // the ridge: a darker stripe along the spine, widest at the front where its two crowns are, tapering to the hips
  const ridge = (x, y, az) => {
    for (const cx of [-0.032, 0.032]) if (y > 0.4 && Math.hypot(x * 0.13 - cx, az - 0.455) < 0.022) return CROWN;
    const w = 0.33 * clamp((az - 0.04) / 0.2, 0, 1);
    return y > 0.6 && az > 0.04 && az < 0.5 && Math.abs(x) < w ? RIDGE : null;
  };
  paintedBlob(0.126, 0.143, 0.23, (x, y, z) => ridge(x, y, 0.12 + z * 0.23) || COAT, rear, 0, -0.01, 0.12 - MID, 18);
  paintedBlob(0.122, 0.14, 0.17, (x, y, z) => ridge(x, y, 0.21 + z * 0.17) || COAT, front, 0, -0.004, 0.01, 18);   // bridges the two halves        // back half of the body
  paintedBlob(0.13, 0.145, 0.22, (x, y, z) => ridge(x, y, 0.32 + z * 0.22) || COAT, front, 0, -0.012, 0.32 - MID, 18);   // front half
  // the deep chest, with the white band low on the front
  dog.chest = paintedBlob(0.14, 0.17, 0.17, (x, y, z) => ((z > 0.5 && y < 0.1 && Math.abs(x) < 0.46) || (y < -0.55 && Math.abs(x) < 0.4) ? WHITE : ridge(x * 0.14 / 0.13, y, 0.42 + z * 0.17) || COAT), front, 0, -0.035, 0.42 - MID, 16);
  const strip = (x, y, az) => (y < -0.25 && Math.abs(x) < 0.42 * clamp((az - 0.06) / 0.22, 0, 1) ? WHITE : BELLY);   // white down the middle of his tummy, narrowing to nothing by the hips
  paintedBlob(0.1, 0.07, 0.13, (x, y, z) => strip(x, y, 0.15 + z * 0.13), rear, 0, -0.105, 0.15 - MID, 10);
  paintedBlob(0.1, 0.07, 0.15, (x, y, z) => strip(x, y, 0.3 + z * 0.15), front, 0, -0.11, 0.3 - MID, 10);   // lighter underside
  // neck and head, on a hinge at the shoulders
  const neckG = new THREE.Group(); neckG.position.set(0, 0.08, 0.5 - MID); neckG.rotation.order = "YXZ"; front.add(neckG); dog.neck = neckG;
  const neck = cyl(0.055, 0.094, 0.236, coat, neckG, 0, 0.02, 0.035, 9); neck.rotation.x = 1.08; blob(0.095, 0.09, 0.1, coat, neckG, 0, -0.045, -0.045, 12);
  const head = new THREE.Group(); head.position.set(0, 0.079, 0.171); neckG.add(head); dog.head = head;
  reg(mk(rbox(0.15, 0.13, 0.17, 0.035), coat, head, 0, 0.0, 0.0));                     // skull
  reg(mk(rbox(0.085, 0.08, 0.15, 0.02), dark, head, 0, -0.028, 0.14));                // dark muzzle
  reg(mk(rbox(0.05, 0.035, 0.03, 0.01), nose, head, 0, 0, 0.22));                 // nose
  for (const s of [-1, 1]) {
    dog["eye" + s] = reg(mk(new THREE.SphereGeometry(0.014, 6, 5), eyeM, head, s * 0.042, 0.022, 0.08));
    const ea = reg(mk(rbox(0.075, 0.135, 0.018, 0.008), ear, head, s * 0.083, -0.03, -0.02));   // soft, floppy ears
    ea.rotation.set(0.1, s * 0.25, s * 0.28); dog["ear" + s] = ea;
  }
  const tongue = reg(mk(new THREE.BoxGeometry(0.035, 0.008, 0.05), tongueM, head, 0, -0.078, 0.16)); tongue.rotation.x = 0.55; dog.tongue = tongue;
  // legs: a thigh and a lower leg each, hinged at the top (front legs on the front half, hind legs on the back half)
  dog.legs = [];
  const limb = (a, b, ra, rb, seg = 8) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = cyl(rb, ra, A.distanceTo(B), coat, root, 0, 0, 0, seg); m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); };
  for (const s of [-1, 1]) {   // hind legs, folded for sitting: thigh against the belly, hock on the floor, foot pointing forward
    blob(0.055, 0.105, 0.14, coat, root, s * 0.098, 0.15, 0.045, 10).rotation.x = -0.35;
    limb([s * 0.122, 0.15, 0.145], [s * 0.125, 0.045, -0.02], 0.04, 0.026); blob(0.04, 0.04, 0.04, coat, root, s * 0.122, 0.15, 0.145, 8);
    limb([s * 0.125, 0.03, -0.045], [s * 0.13, 0.026, 0.15], 0.026, 0.026); blob(0.027, 0.027, 0.027, coat, root, s * 0.125, 0.032, -0.04, 7); blob(0.036, 0.024, 0.052, coat, root, s * 0.13, 0.024, 0.165, 7);
    blob(0.048, 0.12, 0.07, coat, front, s * 0.09, -0.069, 0.175, 9).rotation.x = 0.98;   // shoulders
  }
  for (const [side, isFront] of [[-1, 1], [1, 1]]) {
    const top = new THREE.Group(); top.position.set(side * 0.085, -0.04, (isFront ? 0.44 : 0.0) - MID); (isFront ? front : rear).add(top);
    cyl(isFront ? 0.04 : 0.055, 0.03, 0.23, coat, top, 0, -0.115, 0);
    const knee = new THREE.Group(); knee.position.set(0, -0.23, 0); top.add(knee);
    cyl(0.03, 0.023, 0.23, coat, knee, 0, -0.115, 0);
    blob(0.037, 0.024, 0.052, coat, knee, 0, -0.232, 0.015, 7);
    dog.legs.push({ top, knee, side, front: isFront });
  }
  // the tail: long and tapering, in four links so it can wag in a curve (and wrap round him when he curls up)
  let parent = new THREE.Group(); parent.position.set(0, -0.04, -0.38); parent.rotation.x = 0.78; parent.rotation.order = "YXZ"; rear.add(parent); dog.tailBase = parent;
  const tl = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(); if (i) g.position.set(0, 0, -0.1); else g.rotation.order = "YXZ"; parent.add(g);
    const seg = cyl([0.036, 0.03, 0.023, 0.016][i], [0.03, 0.023, 0.016, 0.009][i], 0.11, coat, g, 0, 0, -0.05, 7); seg.rotation.x = Math.PI / 2;
    tl.push(g); parent = g;
  }
  dog.tail = tl;
  root.visible = false; scene.add(root);
  dog.P = Object.assign({}, DOG_SIT);
}
function updateDog(dt, t) {
  const P = DOG_SIT, talking = dog.talkT > 0; if (talking) dog.talkT -= dt;
  dog.hip.position.y = P.hipY + Math.sin(t * 2.4) * 0.004; dog.hip.rotation.x = -P.pitch;
  dog.haunch.position.set(0, -0.046, -0.267); dog.haunch.scale.set(0.122, 0.125, 0.125); dog.chest.position.z = 0.175; dog.chest.scale.z = 0.14;
  for (const L of dog.legs) { L.top.rotation.x = L.front ? P.fl + P.pitch : P.hl; L.knee.rotation.x = L.front ? P.fk : P.hk; }
  dog.head.rotation.set(P.head + P.pitch - 0.35 + (talking ? Math.sin(t * 11) * 0.05 : 0), -dog.heading * 0.6 + Math.sin(t * 0.5) * 0.12, Math.sin(t * 0.8) * 0.13);
  for (const s of [-1, 1]) { dog["eye" + s].scale.y = Math.sin(t * 0.9) > 0.985 ? 0.15 : 1; dog["ear" + s].rotation.x = 0.1 + (talking ? Math.sin(t * 11) * 0.06 : 0); }
  for (const g of dog.extras || []) if (g.userData.spin) g.userData.spin.rotation.y = t * 7;
  dog.tongue.visible = true; dog.wag += dt * 11;
  dog.tail.forEach((g, i) => { g.rotation.y = Math.sin(dog.wag - i * 0.6) * 0.6 * (i ? 0.55 : 1); g.rotation.x = [0, 0.12, 0.12, 0.27][i]; });
  dog.root.position.copy(dog.pos); dog.root.rotation.y = dog.heading;
}
function showDog(on) {
  if (on && !dog.root) {
    buildDog();
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.95), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false })); s.rotation.x = -Math.PI / 2; s.position.set(0.03, 0.002, -0.02); scene.add(s); dog.shadow = s; dressDog();
  }
  if (dog.root) dog.root.visible = dog.shadow.visible = on;
}

// ---- framing -------------------------------------------------------
let host = null, ro = null, who = ["dolly", "frank"], raf = 0, last = 0, time = 0, zoom = 1, lift = 0, orbit = null;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
function layout() {
  if (!host) return;
  const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false);
  const two = who.length === 2, big = who[0] === "rigby", needW = (two ? 0.74 : big ? 0.8 : 0.44) / zoom, needH = (two ? 0.66 : big ? 1.02 : who[0] === "frank" ? 0.66 : 0.6) / zoom;
  const asp = w / h, viewH = Math.max(needH, needW / asp), d = viewH / 2 / Math.tan(camera.fov * Math.PI / 360);
  camera.aspect = asp; const midY = viewH / 2 - 0.035 + lift;
  camera.position.set(0, midY + d * 0.12, d + 0.1); if (orbit) camera.position.set(Math.sin(orbit[0]) * d, midY + d * orbit[1], Math.cos(orbit[0]) * d); camera.lookAt(0, midY, orbit ? 0 : 0.1); camera.updateProjectionMatrix();
  draw(0);
}
function draw(dt) {
  if (!host) return; time += dt;
  for (const n in cat) { const c = cat[n], on = who.includes(n); c.root.visible = c.shadow.visible = on; if (on) update(c, dt, time); }
  const d = who.includes("rigby"); showDog(d); if (d) updateDog(dt, time);
  sky.intensity = d ? 0.62 : 0.8; key.intensity = d ? 0.5 : 0.75; rimA.intensity = d ? 0.4 : 1.3; rimB.intensity = d ? 0.25 : 0.9;   // the black cats need more light than a wheaten dog
  api.onframe?.(dt);
  renderer.render(scene, camera);
}
function loop(ts) { raf = requestAnimationFrame(loop); if (document.hidden) return; const gap = ts - last; if (gap < (still ? 200 : 30)) return; last = ts; draw(Math.min(0.06, gap / 1000)); }
const api = {
  ok: true, canvas,
  mount(el, cast = ["dolly", "frank"], poses = {}, z = 1) {
    host = el; who = cast; zoom = z; lift = 0; el.appendChild(canvas);
    const two = cast.length === 2, D = cat.dolly, F = cat.frank;
    D.pos.set(two ? -0.17 : 0, 0, two ? 0.05 : 0); F.pos.set(two ? 0.16 : 0, 0, 0);
    D.heading = two ? 0.25 : 0.2; F.heading = two ? -0.28 : -0.22; D.side = -1; F.side = 1;
    for (const n in cat) { cat[n].fx = null; cat[n].talkT = 0; cat[n].focus = null; setPose(cat[n], poses[n] || "sit"); for (const k of PK) cat[n].P[k] = cat[n].T[k]; }
    ro?.disconnect(); ro = new ResizeObserver(layout); ro.observe(el); layout();
    cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  },
  unmount() { cancelAnimationFrame(raf); ro?.disconnect(); canvas.remove(); host = null; },
  pose(n, p) { if (cat[n]) setPose(cat[n], p); },
  react(n, fx) { for (const k of n === "both" ? ["dolly", "frank"] : [n]) if (cat[k]) { cat[k].fx = fx; cat[k].fxT = 0; } },
  talk(n, secs) { cat.dolly.talkT = cat.frank.talkT = dog.talkT = 0; if (n === "rigby") dog.talkT = secs; if (cat[n]) cat[n].talkT = secs; },
  dress, cats: cat, scene, onframe: null,
  view(size, cast, turn, up = 0.12, z = 1) {   // for looking a model over from any side (tools/icons.html)
    const box = document.createElement("div"); box.style.cssText = `position:fixed;left:-9999px;width:${size}px;height:${size}px`; document.body.append(box); renderer.setPixelRatio(1); this.mount(box, cast, {}, z);
    orbit = [turn, up]; layout(); for (let i = 0; i < 40; i++) draw(0.05); const u = canvas.toDataURL("image/png"); orbit = null; box.remove(); return u;
  },
  happy(n, o) { happyFace(cat[n], o); },
  snapshot(size, cast, z = 1, up = 0, gap = 1, tilt = 0) {   // used once by tools/icons.html to draw the app icon
    const box = document.createElement("div"); box.style.cssText = `position:fixed;left:-9999px;width:${size}px;height:${size}px`; document.body.append(box);
    renderer.setPixelRatio(1); this.mount(box, cast, {}, z); lift = up; for (const n of cast) cat[n].pos.x *= gap; layout(); for (let i = 0; i < 60; i++) for (const n of cast) { cat[n].lookT = 9; cat[n].tiltT = n === "dolly" ? -tilt : tilt; cat[n].lookTY = 0; cat[n].lookTU = 0.06; cat[n].blinkT = 9; update(cat[n], 0.05, 1); }
    renderer.render(scene, camera); return canvas.toDataURL("image/png");
  },
};
return api;
}
