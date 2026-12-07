// Oski, the Cal mascot, wandering central campus: a random walk over the life module's pedestrian graph (the same Walker the
// "love" scene uses: paths and plazas only, no stairs, wide walks preferred, ground heights baked), pulled gently towards the
// middle of campus. He walks with a bounce, waves at passers-by (and at the camera when it is near) and now and then stops
// for a "Go Bears" fist pump. Self-contained: loaded by one script tag in berkeley.html, no other file knows about it.
//   figure + poses: oski_meshes.js     walking: ../love/wander.js     debug: window.__OSKI__
// Cost: one skinned figure + its outline hull (2 skinned draw calls) + a blob shadow, ~1500 triangles. The walk advances every
// frame (a few hundred flops); bones are only posed while he is within 150 m and in view. Built and shader-compiled in idle
// time once the map is shown, so he never stutters on first sight.
import * as THREE from 'three';
import { buildOski, poseOski } from './oski_meshes.js?v=4';
import { loadGraph, Walker, usePaving } from '../love/wander.js?v=4';
import { clamp, angWrap, smooth } from '../love/geo.js';

const START = { x: -122, z: 330 };            // Sproul Plaza; then he wanders
const CENTRE = { x: -80, z: 130 }, REACH = 240;   // central campus: Sather Gate, Sproul, the Glade, Doe, the Campanile
const rand = (a, b) => a + Math.random() * (b - a);
const B = () => window.__BERKELEY__;
let W = null, buildP = null;

// the love walker, with a soft leash to the middle of campus when choosing the next path
class OskiWalker extends Walker {
  extend() {
    const { E, adj, PX, PZ } = this.G, cands = [];
    for (const e of adj[this.node]) {
      if (e === this.fromEdge && adj[this.node].length > 1) continue;
      const forward = E.a[e] === this.node, far = forward ? E.b[e] : E.a[e];
      let w = 0.4 + Math.min(E.w[e], 8) / 3;
      if (E.w[e] < 1.6) w *= 0.12;
      if (E.len[e] < 4) w *= 0.5;
      if (adj[far].length <= 1) w *= 0.03;
      if (this.recent.includes(e)) w *= 0.15;
      const pa = E.p0[e] + (forward ? 0 : E.np[e] - 1), pb = E.p0[e] + (forward ? E.np[e] - 1 : 0), pc = E.p0[e] + (forward ? Math.min(2, E.np[e] - 1) : Math.max(0, E.np[e] - 3));
      const dx = PX[pc] - PX[pa], dz = PZ[pc] - PZ[pa], l = Math.hypot(dx, dz) || 1;
      w *= 0.4 + 0.6 * ((dx * this.inDir[0] + dz * this.inDir[1]) / l + 1) / 2;
      const off = Math.hypot(PX[pb] - CENTRE.x, PZ[pb] - CENTRE.z) - REACH;
      if (off > 0) w *= Math.exp(-off / 45);                           // drifting out of central campus: unlikely
      cands.push([e, forward, w]);
    }
    if (!cands.length) { const e = this.fromEdge; this.addEdge(e, this.G.E.a[e] === this.node, this.G.E.a[e] === this.node ? 0 : this.G.E.np[e] - 1); return; }
    let tot = 0; for (const c of cands) tot += c[2];
    let r = Math.random() * tot, pick = cands[0]; for (const c of cands) { r -= c[2]; if (r <= 0) { pick = c; break; } }
    this.addEdge(pick[0], pick[1], pick[1] ? 0 : this.G.E.np[pick[0]] - 1);
  }
}

function blobTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(0.6, 'rgba(0,0,0,.25)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

async function build() {
  const b = B(), scene = b.scene;
  const group = new THREE.Group(); group.name = 'OSKI_GROUP'; scene.add(group);
  W = { group, t: 0, last: performance.now(), perfN: 0, perfMs: 0, sp: 0, walkAmt: 0, stopK: 1, g: { kind: null, w: 0, t: 0, dur: 0, in: 0.35 }, next: rand(4, 8), flat: !!window.__OSKI_FLAT__ };
  const G = await loadGraph(import.meta.url);
  W.walker = new OskiWalker(G, START);
  usePaving(W.walker, b);                                                 // the route is kept on the drawn paving (love/wander.js)
  W.o = buildOski(); group.add(W.o.root);
  const bt = blobTexture(), bm = new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
  W.blob = new THREE.Mesh(bg, bm); W.blob.scale.set(0.95, 1, 0.95); W.blob.renderOrder = 2; group.add(W.blob);
  const wk = W.walker; W.o.root.position.set(wk.x, W.flat ? 0 : wk.y, wk.z); W.o.root.rotation.y = wk.heading;
  // pre-compile now (everything visible for one compile pass) so his first appearance never stutters
  group.visible = true;
  try { const p = b.renderer.compileAsync ? b.renderer.compileAsync(group, b.camera, scene) : (b.renderer.compile(group, b.camera, scene), null); if (p && p.catch) p.catch(() => {}); } catch (e) { console.warn('oski compile', e); }
  W.built = true; W.last = performance.now();
  requestAnimationFrame(tick);
}

const _pm = new THREE.Matrix4(), _fr = new THREE.Frustum(), _bs = new THREE.Sphere(), _c = new THREE.Vector3();
function startGesture(kind) {
  const g = W.g; g.kind = kind; g.t = 0; g.dur = kind === 'pump' ? rand(3.0, 4.2) : rand(3.5, 6);
}
function tick(now) {
  requestAnimationFrame(tick);
  if (!W || !W.built) return;
  const p0 = performance.now(), dt = Math.min(0.05, (now - W.last) / 1000); W.last = now; W.t += dt;
  const g = W.g, wk = W.walker;
  // gesture state machine: walk 6-14 s, then wave (walking on) or pump (stopped)
  if (g.kind) {
    g.t += dt;
    const left = g.dur - g.t; g.w = Math.min(smooth(0, 0.35, g.t), smooth(0, 0.35, left));
    if (left <= 0) { g.kind = null; g.w = 0; W.next = rand(6, 14); }
  } else if ((W.next -= dt) < 0) startGesture(Math.random() < 0.62 ? 'wave' : 'pump');
  const want = g.kind === 'pump' ? 1 - smooth(0.05, 0.6, g.w) : 1;           // stand still for the fist pump
  W.stopK += (want - W.stopK) * Math.min(1, dt * 5);
  wk.step(dt * W.stopK);
  const cx = wk.x, cz = wk.z, gy = W.flat ? 0 : wk.y, hd = wk.heading;
  const cam = B().camera.position, d2 = (cam.x - cx) ** 2 + (cam.z - cz) ** 2;
  W.group.visible = d2 < 420 * 420;
  let active = d2 < 150 * 150;
  if (active) { _pm.multiplyMatrices(B().camera.projectionMatrix, B().camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); _bs.set(_c.set(cx, gy + 1, cz), 5); active = _fr.intersectsSphere(_bs); }
  if (!active) { W.perfN++; W.perfMs += performance.now() - p0; return; }
  W.sp += (wk.speed - W.sp) * Math.min(1, dt * 8);
  W.walkAmt = smooth(0.04, 0.7, W.sp);
  // head: while waving he looks at the camera if it is near and roughly in front
  let look = 0;
  if (g.kind === 'wave' || g.kind === 'pump') { const rel = angWrap(Math.atan2(cam.x - cx, cam.z - cz) - hd); look = clamp(rel, -0.9, 0.9) * g.w * 0.8; }
  const o = W.o;
  o.root.position.set(cx, gy, cz); o.root.rotation.y = hd;
  poseOski(o, W.sp * dt * Math.PI / 0.74, W.walkAmt, W.t, g, look);
  W.blob.position.set(cx, gy + 0.03, cz);
  W.perfN++; W.perfMs += performance.now() - p0;
}

// build + pre-compile in the background once the map is shown (no work at all until then)
{
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
  const iv = setInterval(() => {
    if (!(window.__BERKELEY_READY__ && window.__BERKELEY_READY__() && window.__ALL_LOADED__ && window.__ALL_LOADED__())) return;
    clearInterval(iv);
    idle(() => { if (!W && !buildP) buildP = (async () => { try { await build(); } catch (e) { console.error('oski', e); W = null; } })(); }, { timeout: 8000 });
  }, 1500);
}
window.__OSKI__ = {
  get world() { return W; }, perf: () => ({ n: W.perfN, ms: W.perfMs / Math.max(1, W.perfN) }), perfReset: () => { W.perfN = 0; W.perfMs = 0; },
  gesture: (k) => startGesture(k), where: () => ({ x: W.walker.x, z: W.walker.z, y: W.walker.y, heading: W.walker.heading }),
  tris: () => W.o.tris,
};
