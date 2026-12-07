// Easter egg: type "love" and the camera flies to Alain and Leslie, hand in hand on the Bancroft Way sidewalk, with Rigby on
// a leash and the kittens Frank and Dolly trotting along. Nothing is built until the first time.
import * as THREE from 'three';
import { buildHuman, animateHuman, shoulderWorld, armIK, ALAIN, LESLIE } from './humans.js?v=4';
import { buildDog, animateDog, dogCollar, buildCat, animateCat, DOLLY, FRANK } from './animals.js?v=2';
import { clamp, lerp, smooth, angWrap } from './geo.js';
import { loadGraph, Walker, usePaving } from './wander.js?v=4';

// ------------------------------------------------------------------ where: a random walk over the whole campus (see wander.js)
const START = { x: -165, z: -90 };                                      // on the Memorial Glade side: the first spot, then they wander
const SPEED = 1.1, HALF = 0.38;                                         // m/s, half the distance between Alain and Leslie
const N = { x: 0, z: -1 };                                              // unit vector to Alain's side (the road side), updated every frame

const B = () => window.__BERKELEY__;
const rand = (a, b) => a + Math.random() * (b - a);
const FILL = { value: 0 };
let W = null;                      // the built world
let following = false, pending = false, building = false, bannerEl = null, buildP = null;

// ------------------------------------------------------------------ keyboard / pointer
let typed = '';
document.addEventListener('keydown', (e) => {
  const tg = e.target;
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || (tg && (/INPUT|TEXTAREA|SELECT/.test(tg.tagName) || tg.isContentEditable))) return;
  if (e.key.length === 1) {
    typed = (typed + e.key.toLowerCase()).slice(-4);
    if (typed === 'love') {
      typed = ''; e.preventDefault(); e.stopImmediatePropagation();     // the final "e" must not also mean "enter vehicle"
      loveMode();
      return;
    }
  } else typed = '';
  if (following && !e.repeat) stopFollow();
}, { capture: true });
for (const ev of ['pointerdown', 'wheel', 'touchstart']) window.addEventListener(ev, () => { if (following) stopFollow(); }, { capture: true, passive: true });

// ------------------------------------------------------------------ banner
function banner() {
  if (!bannerEl) {
    const st = document.createElement('style');
    st.textContent = `#loveBanner{position:fixed;left:50%;top:42%;z-index:30;pointer-events:none;white-space:nowrap;opacity:0;transform:translate(-50%,-50%) scale(.6);
      font-family:"Newsreader",Georgia,serif;font-weight:600;font-size:clamp(30px,6vw,64px);color:#fff0f3;letter-spacing:.01em;
      text-shadow:0 2px 0 #b3203f,0 6px 24px rgba(160,20,60,.55)}
      #loveBanner svg{width:.8em;height:.8em;vertical-align:-.08em;margin-right:.18em;filter:drop-shadow(0 2px 0 #8c1530) drop-shadow(0 4px 12px rgba(160,20,60,.5))}
      #loveBanner.show{animation:loveBn 2.1s cubic-bezier(.2,.9,.3,1.2) forwards}
      @keyframes loveBn{0%{opacity:0;transform:translate(-50%,-50%) scale(.6)}14%{opacity:1;transform:translate(-50%,-50%) scale(1.08)}24%{transform:translate(-50%,-50%) scale(1)}
      72%{opacity:1;transform:translate(-50%,-50%) scale(1)}100%{opacity:0;transform:translate(-50%,-54%) scale(.96)}}`;
    document.head.appendChild(st);
    bannerEl = document.createElement('div'); bannerEl.id = 'loveBanner'; bannerEl.setAttribute('aria-live', 'polite');
    bannerEl.innerHTML = '<svg viewBox="0 0 32 29"><path fill="#ff4d6d" d="M16 28C5 20 1 14 1 8.5 1 4 4.4 1 8.3 1c3 0 5.9 1.8 7.7 4.6C17.800 2.800 20.700 1 23.700 1 27.600 1 31 4 31 8.500 31 14 27 20 16 28z"/><path fill="#ff9fb3" d="M8 5c-2.500.4-4 2.300-4 4.500"  stroke="#ff9fb3" stroke-width="2" stroke-linecap="round" fill="none"/></svg>Love Mode Activated';
    document.body.appendChild(bannerEl);
  }
  bannerEl.classList.remove('show'); void bannerEl.offsetWidth; bannerEl.classList.add('show');
}

// ------------------------------------------------------------------ ground heights (raycast only for the path ahead, in idle time)
const rc = new THREE.Raycaster(), RO = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);
function groundTargets() {
  const b = B(), out = [b.layers.terrain, b.layers.site];
  for (const o of b.scene.children) if (o.name && /^zone_/.test(o.name)) out.push(o);
  for (const v of (W && W.lm) || []) out.push(v);
  return out;
}
function groundAt(x, z, hint) {
  const b = B();
  RO.set(x, 300, z); rc.set(RO, DOWN); rc.far = 420;
  let h = rc.intersectObjects([b.layers.terrain, b.layers.site], true);
  const tY = h.length ? h[0].point.y : hint;
  RO.set(x, tY + 1.15, z); rc.set(RO, DOWN); rc.far = 60;
  h = rc.intersectObjects(W.targets, true);
  let y = tY;
  for (const k of h) if (!k.face || k.face.normal.y > 0.35 || k.object.parent === b.layers.terrain) { y = k.point.y; break; }
  return Math.abs(y - hint) < 0.7 ? y : hint;                            // keep the baked height if a ray hit something odd (a roof, a lamp)
}
const groundY = () => W.walker.y;

// ------------------------------------------------------------------ build
function makeMats() {
  // toon: banded lighting (the darkest band is still fairly bright, so faces never go black) + an inverted-hull outline
  const gm = new THREE.DataTexture(new Uint8Array([150, 195, 232, 255]), 4, 1, THREE.RedFormat); gm.minFilter = gm.magFilter = THREE.NearestFilter; gm.needsUpdate = true;
  const patch = (m) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFill = FILL;
      sh.fragmentShader = 'uniform float uFill;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uFill + vec3(uFill * 0.06);');
    };
    return m;
  };
  const outline = (w) => {
    const m = new THREE.MeshBasicMaterial({ color: 0x1a1220, side: THREE.BackSide });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute vec3 onormal;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normalize(onormal) * ' + w.toFixed(4) + ';');
    };
    return m;
  };
  const plain = patch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gm }));
  const mk = (flat, w) => { const m = patch(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gm, flatShading: flat })); m.userData.outline = outline(w); m.userData.plain = plain; return m; };
  return { smooth: mk(false, 0.011), flat: mk(true, 0.009) };
}
function heartTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.translate(32, 34); g.scale(1.9, 1.9); g.beginPath(); g.moveTo(0, 14); g.bezierCurveTo(-18, 3, -14, -14, -6, -13); g.bezierCurveTo(-2, -12, 0, -8, 0, -6);
  g.bezierCurveTo(0, -8, 2, -12, 6, -13); g.bezierCurveTo(14, -14, 18, 3, 0, 14); g.closePath();
  g.fillStyle = '#ff4d6d'; g.fill(); g.lineWidth = 1.4; g.strokeStyle = '#d4264b'; g.stroke();
  g.beginPath(); g.ellipse(-7, -6, 3, 2, -0.6, 0, 7); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function blobTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(0.6, 'rgba(0,0,0,.25)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

async function build() {
  const b = B(), scene = b.scene, mats = makeMats();
  const group = new THREE.Group(); group.name = 'LOVE'; scene.add(group);
  W = { group, mats, speed: 0, mode: 'walk', heading: 0, t: 0, tris: 0, hearts: [], heartT: 0, perfN: 0, perfMs: 0, last: 0, fillT: 0, look: [{ t: 2, k: 0 }, { t: 4, k: 0 }] };
  const G = await loadGraph(import.meta.url);
  W.walker = new Walker(G, START); W.targets = groundTargets();
  usePaving(W.walker, b, () => W.lm || []);                                // keep the route on the drawn paving (idle-sliced probes)
  // the hand-built landmark models (and their ground slabs) are promises of groups: add them to the ground rays when resolved
  Promise.all(b.landmarks.map((L) => L.variants && L.variants.day)).then((gs) => { W.lm = gs.filter((g) => g && g.isObject3D); W.targets = groundTargets(); }).catch(() => {});
  W.heading = W.walker.heading;
  const idle = window.requestIdleCallback || ((f) => setTimeout(() => f({ timeRemaining: () => 4 }), 40));
  const refine = (dl) => { if (W && W.walker) { let n = 0; while (n++ < 8 && dl.timeRemaining() > 2) W.walker.refineSome((x, z) => groundAt(x, z, W.walker.y), 1); } idle(refine); };
  idle(refine);

  W.alain = buildHuman(ALAIN, FILL); W.leslie = buildHuman(LESLIE, FILL);
  W.dog = buildDog(mats.flat); W.dolly = buildCat(mats.flat, DOLLY); W.frank = buildCat(mats.flat, FRANK);
  for (const o of [W.alain.root, W.leslie.root, W.dog.root, W.dolly.root, W.frank.root]) group.add(o);
  W.alain.jw = [0, 0]; W.leslie.jw = [0, 0];
  W.agents = [  // animals follow slots in the couple's frame: l = along the road normal (+ = road side), f = along the walk direction
    { o: W.dog, kind: 'dog', l: -1.25, f: 0.5, K: 2.6, vmax: 2.2, x: 0, z: 0, h: 0, v: 0, hy: 0 },
    { o: W.dolly, kind: 'cat', l: -0.02, f: 0.62, K: 3.4, vmax: 2.6, x: 0, z: 0, h: 0, v: 0, hy: 0 },
    { o: W.frank, kind: 'cat', l: 0.78, f: 0.32, K: 3.2, vmax: 2.6, x: 0, z: 0, h: 0, v: 0, hy: 0 },
  ];
  // blob shadows (the app's shadow map is static)
  const bt = blobTexture(), bm = new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
  const mkBlob = (sx, sz) => { const m = new THREE.Mesh(bg, bm); m.scale.set(sx, 1, sz); m.renderOrder = 2; group.add(m); return m; };
  W.blobs = { alain: mkBlob(0.8, 0.8), leslie: mkBlob(0.75, 0.75), dog: mkBlob(0.42, 1.0), dolly: mkBlob(0.26, 0.45), frank: mkBlob(0.32, 0.55) };
  // the leash: a thin line, a sagging catenary from Leslie's hand to Rigby's collar
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 3), 3));
  W.leash = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xb3262e })); W.leash.frustumCulled = false; group.add(W.leash);
  // floating hearts
  const ht = heartTexture();
  for (let i = 0; i < 8; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ht, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    sp.visible = false; sp.renderOrder = 10; group.add(sp); W.hearts.push({ sp, t: 9, x: 0, z: 0 });
  }
  W.tris = Math.round(W.alain.tris + W.leslie.tris + W.dog.tris + W.dolly.tris + W.frank.tris);
  W.last = performance.now();
  // pre-compile every shader now (the couple, pets, leash, hearts) so typing "love" never stutters; hidden until then
  group.visible = false;
  const was = []; group.traverse((o) => { was.push([o, o.visible]); o.visible = true; });
  const vg = group.visible; group.visible = true;
  try { const p = b.renderer.compileAsync ? b.renderer.compileAsync(group, b.camera, scene) : (b.renderer.compile(group, b.camera, scene), null); if (p && p.catch) p.catch(() => {}); } catch (e) { console.warn('love compile', e); }
  for (const [o, v] of was) o.visible = v;
  group.visible = vg; W.built = true;
  requestAnimationFrame(tick);
}

// ------------------------------------------------------------------ per-frame
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
function lookTarget(L, dt, partnerRel) {
  L.t -= dt;
  if (L.t < 0) { if (L.k) { L.k = 0; L.t = rand(3, 7); } else { L.k = 1; L.t = rand(1.2, 2.0); } }
  return L.k ? clamp(partnerRel, -1, 1) * 0.3 : 0;
}
const _tJ = new THREE.Vector3(), _tF = new THREE.Vector3(), _hp = new THREE.Vector3(), _col = new THREE.Vector3(), _bc = new THREE.Vector3();
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _bs = new THREE.Sphere();
let _sh = 0, _ch = 1, _cx = 0, _cz = 0, _gy = 0, _tx = 0, _tz = 0, _walkAmt = 0;
const _sa = new THREE.Vector3(), _sl = new THREE.Vector3(), _M = new THREE.Vector3(), _T = new THREE.Vector3(), _L = new THREE.Vector3();
function lookHuman(h, o, Lk, dt, t) {   // head glances at the partner now and then
  const dxw = o.wx - h.wx, dzw = o.wz - h.wz, dxl = dxw * _ch - dzw * _sh, dzl = dxw * _sh + dzw * _ch, inner = dxl > 0 ? 1 : 0, k = Math.min(1, dt * 7);
  h.jw[0] += ((inner === 0 ? 1 : 0) - h.jw[0]) * k; h.jw[1] += ((inner === 1 ? 1 : 0) - h.jw[1]) * k;
  const want = lookTarget(Lk, dt, Math.atan2(dxl, dzl) / 1.2);
  h.headYaw += (want - h.headYaw) * Math.min(1, dt * 5);
}
function placeHuman(h, side, hd) {   // side +1 = road side
  const px = _cx + N.x * HALF * side, pz = _cz + N.z * HALF * side;
  h.root.position.set(px, _gy, pz); h.root.rotation.y = hd; h.wx = px; h.wz = pz; h.side = side;
}
function poseCouple(dt, t, cx, cz, gy, tx, tz, hd) {
  _sh = Math.sin(hd); _ch = Math.cos(hd); _cx = cx; _cz = cz; _gy = gy; _tx = tx; _tz = tz;
  _walkAmt = smooth(0.04, 0.7, W.speed);
  const a = W.alain, l = W.leslie, adv = W.speed * dt * Math.PI / 0.74;   // the player's stride, and both in step
  placeHuman(a, 1, hd); placeHuman(l, -1, hd);
  lookHuman(a, l, W.look[0], dt, t); lookHuman(l, a, W.look[1], dt, t);
  animateHuman(a, dt, adv, _walkAmt, t); animateHuman(l, dt, adv, _walkAmt, t);     // legs, spine, head, free arm swing (player/anim.js); updates world matrices
  // joined hands: a point between the two inner shoulders, hanging below them, a little ahead, with the walk's sway
  const ai = a.jw[1] > a.jw[0] ? 1 : 0, li = l.jw[1] > l.jw[0] ? 1 : 0;
  shoulderWorld(a, ai, _sa); shoulderWorld(l, li, _sl);
  const sw = Math.sin(a.anim.st.phase) * 0.035 * _walkAmt, bob = Math.sin(a.anim.st.phase * 2) * 0.008 * _walkAmt;
  _M.addVectors(_sa, _sl).multiplyScalar(0.5); _M.y -= 0.375 + bob; _M.x += _tx * (0.1 + sw); _M.z += _tz * (0.1 + sw);
  armIK(a, ai, _M, a.jw[ai]);
  // Leslie: inner hand in Alain's, outer hand holds the leash out to her side and a little ahead
  for (let i = 0; i < 2; i++) {
    _L.set((i ? 1 : -1) * (0.242 + 0.1), 0.745, 0.15 + Math.sin(t * 1.6 + i) * 0.01); l.root.localToWorld(_L);
    _T.lerpVectors(_L, _M, l.jw[i]);
    armIK(l, i, _T, 1);
    if (i === 1 - li) l.leash = (l.leashPt || (l.leashPt = new THREE.Vector3())).copy(l.wrist);
  }
}
function tick(now) {
  requestAnimationFrame(tick);
  if (!W || !W.armed) return;
  const p0 = performance.now(), dt = Math.min(0.05, (now - W.last) / 1000); W.last = now; W.t += dt;
  const b = B(), t = W.t;
  // --- the couple wander along the walk graph
  const wk = W.walker; wk.step(dt);
  W.speed = wk.speed; W.heading = wk.heading;
  const cx = wk.x, cz = wk.z, gy = wk.y, hd = wk.heading;
  const tx = Math.sin(hd), tz = Math.cos(hd), vx = wk.vx, vz = wk.vz;       // travel direction, velocity
  N.x = Math.cos(hd) * wk.sideS; N.z = -Math.sin(hd) * wk.sideS;           // towards Alain's side
  // follow camera (before the far-away early-out so it never loses them)
  if (following) followCamera(dt, cx, gy, cz);
  // hide when far away
  const cam = b.camera.position, far = Math.hypot(cam.x - cx, cam.z - cz) > 420;
  W.group.visible = !far;
  // hearts, subtle, for the first ~4 s of following
  stepHearts(dt, cx, gy, cz);
  // night fill light (no real lights: a multiplier on the albedo)
  if ((W.fillT -= dt) < 0) { W.fillT = 0.5; const sl = document.getElementById('sunSlider'), hr = sl ? parseFloat(sl.value) : 12; const night = hr >= 18.75 || hr <= 6.25, dusk = !night && hr >= 17.6; FILL.value = (night ? 0.3 : dusk ? 0.1 : 0) * (following ? 1.5 : 1); }
  // pose only when within 150 m and in view (the couple keeps walking regardless)
  let active = !far && Math.hypot(cam.x - cx, cam.y - gy, cam.z - cz) < 150;
  if (active) { _pm.multiplyMatrices(b.camera.projectionMatrix, b.camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); _bs.set(_bc.set(cx, gy + 1, cz), 6); active = _fr.intersectsSphere(_bs); }
  if (!active) { for (const A of W.agents) A.init = false; W.perfN++; W.perfMs += performance.now() - p0; return; }

  poseCouple(dt, t, cx, cz, gy, tx, tz, hd);
  W.blobs.alain.position.set(W.alain.wx, gy + 0.03, W.alain.wz); W.blobs.leslie.position.set(W.leslie.wx, gy + 0.03, W.leslie.wz);

  // --- animals
  stepAnimals(dt, t, cx, cz, gy, tx, tz, vx, vz);
  // --- leash from Leslie's free hand to Rigby's collar
  const l = W.leslie, hp = _hp.copy(l.leashPt); hp.y -= 0.03;     // the wrist of the arm that is not joined (posed above)
  const col = _col.copy(dogCollar(W.dog, _v2));
  const chord = hp.distanceTo(col), slack = 1.25, sag = Math.sqrt(Math.max(0.0004, 3 * chord * Math.max(0, slack - chord) / 8));
  const pos = W.leash.geometry.attributes.position;
  for (let i = 0; i < 14; i++) { const u = i / 13, k = 4 * u * (1 - u); pos.setXYZ(i, lerp(hp.x, col.x, u), lerp(hp.y, col.y, u) - sag * k, lerp(hp.z, col.z, u)); }
  pos.needsUpdate = true;
  W.perfN++; W.perfMs += performance.now() - p0;
}

const _pc = { x: 0, z: 0 };
// project (x, z) so that it lies within +-hw of the walk path's centre line (the leader's position and direction)
function pavingClamp(A, x, z, hw) {
  const wk = W.walker, nx = wk.dz, nz = -wk.dx, across = (x - wk.lx) * nx + (z - wk.lz) * nz;
  if (Math.abs(across) > hw) { const d = across - Math.sign(across) * hw; x -= nx * d; z -= nz * d; }
  _pc.x = x; _pc.z = z;
}
function stepAnimals(dt, t, cx, cz, gy, tx, tz, vx, vz) {
  const gy0 = gy;
  for (let k = 0; k < 3; k++) {
    const A = W.agents[k], o = A.o;
    if (!A.init) { A.x = cx + N.x * A.l + tx * A.f; A.z = cz + N.z * A.l + tz * A.f; A.h = W.heading; A.init = true; A.hopT = 0; A.hopNext = rand(5, 10); A.hy = 0; }
    // slot: in the couple's frame, a little wander
    const wl = Math.sin(t * 1.3 + k * 2) * 0.07, wf = Math.sin(t * 0.9 + k) * 0.1;
    let sx, sz, hw = 9;
    if (A.kind === 'dog') {   // Rigby keeps off the grass: beside Leslie when the paving is wide enough, else behind her, always inside the path edge less 0.3 m
      const wk = W.walker, hwT = Math.max(0.12, wk.lhw - 0.35);
      hw = W.dogHw = W.dogHw === undefined ? hwT : W.dogHw + (hwT - W.dogHw) * Math.min(1, dt * 1.5);
      const b0 = 1 - smooth(0.5, 0.8, hw), lat = lerp(Math.min(hw, 0.95), Math.min(hw, 0.3), b0), ff0 = lerp(0.5, -0.9, b0);
      // is his nominal spot (beside Leslie, or behind on a narrow path) on paving? probed ~5x a second; if not he falls in directly behind her on the centre line
      pavingClamp(A, cx - N.x * lat + tx * ff0, cz - N.z * lat + tz * ff0, hw);
      if ((W.dogPT = (W.dogPT || 0) - dt) < 0) { W.dogPT = 0.2; W.dogOff = W.walker.paved ? !W.walker.paved(_pc.x, _pc.z, gy) : false; }
      const dB = W.dogB = (W.dogB || 0) + ((W.dogOff ? 1 : 0) - (W.dogB || 0)) * Math.min(1, dt * 3), ff = lerp(0.5, -0.9, Math.max(b0, dB));
      hw *= 1 - dB;
      sx = cx - N.x * (lat + wl * 0.4) * (1 - dB) + tx * (ff + wf * 0.5); sz = cz - N.z * (lat + wl * 0.4) * (1 - dB) + tz * (ff + wf * 0.5);
      pavingClamp(A, sx, sz, hw, true);
      sx = _pc.x; sz = _pc.z;
      const sgn = W.walker.sideS >= 0 ? 1 : -1, q = -((sx - cx) * W.walker.dz - (sz - cz) * W.walker.dx) * sgn;   // metres out on Leslie's side
      if (q < 0.15 && dB < 0.5) { sx += (0.15 - q) * W.walker.dz * -sgn; sz += (0.15 - q) * -W.walker.dx * -sgn; }   // never across to Alain's side
    } else { sx = cx + N.x * (A.l + wl) + tx * (A.f + wf); sz = cz + N.z * (A.l + wl) + tz * (A.f + wf); }
    let dx = sx - A.x, dz = sz - A.z; const dist = Math.hypot(dx, dz);
    let vxd = vx + dx * A.K, vzd = vz + dz * A.K; const vm = Math.hypot(vxd, vzd);
    const cap = A.vmax * (dist > 1.0 ? 1.2 : 1);
    if (vm > cap) { vxd *= cap / vm; vzd *= cap / vm; }
    const spd = Math.hypot(vxd, vzd), cur = A.v; A.v += (spd - cur) * Math.min(1, dt * 8);
    A.x += vxd * dt; A.z += vzd * dt;
    if (A.kind === 'dog') { pavingClamp(A, A.x, A.z, hw, false); A.x = _pc.x; A.z = _pc.z; }
    // heading: where we are going; near the slot and nearly still: where the couple faces
    const want = A.v > 0.18 ? Math.atan2(vxd, vzd) : W.heading;
    A.h += angWrap(want - A.h) * Math.min(1, dt * (A.kind === 'dog' ? 5 : 9));
    // hops: now and then, and when lagging behind
    if (A.kind === 'cat') {
      if (A.hopT <= 0) { A.hopNext -= dt; if (A.hopNext < 0 || (dist > 1.1 && A.hopNext < 6)) { A.hopT = 0.0001; A.hopNext = rand(6, 12); } }
      else { A.hopT += dt; if (A.hopT > 0.5) A.hopT = 0; }
    }
    const hopY = A.hopT > 0 ? 0.16 * Math.sin(Math.PI * A.hopT / 0.5) : 0;
    const y = gy0 + hopY;
    o.root.position.set(A.x, y, A.z); o.root.rotation.y = A.h;
    const lookYaw = A.kind === 'dog' ? Math.sin(t * 0.5) * 0.25 : 0;
    if (A.kind === 'dog') animateDog(o, dt, t, A.v, lookYaw);
    else { animateCat(o, dt, t, A.v, lookYaw, hopY > 0.01); o.root.position.y += o.bob || 0; }
    const bl = k === 0 ? W.blobs.dog : k === 1 ? W.blobs.dolly : W.blobs.frank;
    bl.position.set(A.x, y - hopY + 0.03, A.z); bl.rotation.y = A.h;
  }
}

// ------------------------------------------------------------------ camera
let fly = null;
function loveMode() {
  banner();
  const b = B();
  if (!b || !window.__BERKELEY_READY__ || !window.__BERKELEY_READY__()) {   // map not shown yet: do it once it is
    if (!pending) { pending = true; const iv = setInterval(() => { if (window.__BERKELEY_READY__ && window.__BERKELEY_READY__()) { clearInterval(iv); pending = false; go(); } }, 300); }
    return;
  }
  go();
}
const mkBuild = () => (async () => { building = true; try { await build(); } catch (e) { console.error('love', e); W = null; } building = false; })();
async function go() {
  const b = B();
  if (!W || !W.armed) {
    if (!W || !W.built) { if (!buildP) buildP = mkBuild(); await buildP; buildP = null; }
    if (!W) return;
    { const wk = W.walker; const t0 = performance.now(); while (wk.cI < 30 && performance.now() - t0 < 60 && wk.correctSome(1)); wk.leader(); wk.x = wk.lx; wk.z = wk.lz; wk.y = wk.ly; }   // the first stretch of route is on the paving before they appear
    W.armed = true; W.last = performance.now(); W.group.visible = true;
  }
  const btn = document.getElementById('btnWalk');
  if (btn && btn.classList.contains('on')) window.__SET_WALK__(false);
  const wk = W.walker, hd = wk.heading, tx = Math.sin(hd), tz = Math.cos(hd), gy = wk.y;
  const nx = Math.cos(hd) * wk.sideS, nz = -Math.sin(hd) * wk.sideS, ahead = 1.5 * SPEED;   // they walk a bit while the camera flies
  const px = wk.x + tx * ahead, pz = wk.z + tz * ahead;
  const target = [px, gy + 0.85, pz], pos = [px + nx * 7 + tx * 4.5, gy + 3.2, pz + nz * 7 + tz * 4.5];
  b.flyTo(pos, target, 1500);
  following = true; fly = { until: performance.now() + 1550 }; W.followT = 0; W.heartT = 0;
  for (const h of W.hearts) { h.sp.visible = false; h.t = 9; }
  W.heartVis = 1; W.fillT = 0;
}
function stopFollow() {
  if (!following) return;
  following = false;
  const b = B(); if (fly && performance.now() < fly.until) b.flyTo([b.camera.position.x, b.camera.position.y, b.camera.position.z], [b.controls.target.x, b.controls.target.y, b.controls.target.z], 1);
  fly = null; W.fillT = 0;
}
function followCamera(dt, cx, gy, cz) {
  const b = B(); W.followT += dt;
  if (fly && performance.now() < fly.until) return;                         // the app's fly-to is still moving the camera
  fly = null;
  const ctl = b.controls, cam = b.camera;
  const nx = cx, ny = gy + 0.85, nz = cz, k = Math.min(1, dt * 5);
  const dX = (nx - ctl.target.x) * k, dY = (ny - ctl.target.y) * k, dZ = (nz - ctl.target.z) * k;
  ctl.target.x += dX; ctl.target.y += dY; ctl.target.z += dZ;
  cam.position.x += dX; cam.position.y += dY; cam.position.z += dZ;
  // slowly steer round to a three-quarter front view of wherever they are heading
  const ox = cam.position.x - ctl.target.x, oz = cam.position.z - ctl.target.z, r = Math.hypot(ox, oz) || 1;
  const want = W.heading + 0.7 * (W.walker.sideS >= 0 ? 1 : -1), az = Math.atan2(ox, oz), na = az + angWrap(want - az) * Math.min(1, dt * 0.3);
  cam.position.x = ctl.target.x + Math.sin(na) * r; cam.position.z = ctl.target.z + Math.cos(na) * r;
  cam.position.y = Math.max(cam.position.y, gy + 1.2);
}

// ------------------------------------------------------------------ hearts
function stepHearts(dt, cx, gy, cz) {
  // hearts exist only in love mode: a gentle trickle while following, fading out within ~0.5 s once it ends
  W.heartVis = following ? 1 : Math.max(0, (W.heartVis || 0) - dt * 2);
  if (following && (W.heartCool = (W.heartCool || 0) - dt) < 0) {
    W.heartCool = 0.65;
    for (let i = 0; i < W.hearts.length; i++) { const h = W.hearts[i]; if (h.t >= 2.4) { h.t = 0; h.x = (Math.random() - 0.5) * 0.7; h.z = (Math.random() - 0.5) * 0.7; h.sz = rand(0.22, 0.34); h.ph = Math.random() * 6; break; } }
  }
  for (let i = 0; i < W.hearts.length; i++) {
    const h = W.hearts[i];
    if (h.t >= 2.4 || W.heartVis <= 0) { h.sp.visible = false; if (!following) h.t = 9; continue; }
    h.t += dt; const u = h.t / 2.4;
    h.sp.visible = true;
    h.sp.position.set(cx + N.x * h.x + h.z * 0.3 + Math.sin(h.ph + h.t * 2) * 0.08, gy + 1.8 + h.t * 0.55, cz + N.z * h.x);
    h.sp.scale.setScalar(h.sz * (0.6 + 0.4 * smooth(0, 0.2, u)));
    h.sp.material.opacity = 0.85 * smooth(0, 0.12, u) * (1 - smooth(0.6, 1, u)) * Math.min(1, W.heartVis);
  }
}

// build + pre-compile in the background once the map is shown (no work at all until then)
{
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
  const iv = setInterval(() => {
    if (!(window.__BERKELEY_READY__ && window.__BERKELEY_READY__() && window.__ALL_LOADED__ && window.__ALL_LOADED__())) return;
    clearInterval(iv);
    idle(() => { if (!W && !buildP) buildP = mkBuild(); }, { timeout: 8000 });
  }, 1500);
}
window.__LOVE__ = { pave: () => (W && W.walker ? { ...W.walker.pstat, probed: W.walker.cI, lhw: W.walker.lhw } : null), trigger: loveMode, get world() { return W; }, spot: { START, N }, walker: () => W.walker, perf: () => ({ n: W.perfN, ms: W.perfMs / Math.max(1, W.perfN) }), perfReset: () => { W.perfN = 0; W.perfMs = 0; }, groundY: () => (W ? W.walker.y : 0) };
