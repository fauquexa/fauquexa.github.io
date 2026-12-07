// Easter egg: type "love" and the camera flies to Alain and Leslie, hand in hand on the Bancroft Way sidewalk, with Rigby on
// a leash and the kittens Frank and Dolly trotting along. Nothing is built until the first time.
import * as THREE from 'three';
import { buildHuman, animateHuman, solveArms, freeHand, ALAIN, LESLIE } from './humans.js';
import { buildDog, animateDog, dogCollar, buildCat, animateCat, DOLLY, FRANK } from './animals.js';
import { clamp, lerp, smooth, angWrap } from './geo.js';

// ------------------------------------------------------------------ where: the south sidewalk of Bancroft Way (local metres)
const P0 = { x: 36.0, z: 352.6 }, P1 = { x: -4.0, z: 359.2 };         // walk line, ~40 m, centre of the sidewalk
const LEN = Math.hypot(P1.x - P0.x, P1.z - P0.z);
const DX = (P1.x - P0.x) / LEN, DZ = (P1.z - P0.z) / LEN;               // direction of increasing s (west-south-west)
const SPEED = 1.1, HALF = 0.27;                                          // m/s, half the distance between Alain and Leslie
const N = (() => { const nx = -DZ, nz = DX; return nz <= 0 ? { x: nx, z: nz } : { x: DZ, z: -DX }; })();   // unit normal pointing to the road (north, smaller z)

const B = () => window.__BERKELEY__;
const rand = (a, b) => a + Math.random() * (b - a);
const FILL = { value: 0 };
let W = null;                      // the built world
let following = false, pending = false, bannerEl = null;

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

// ------------------------------------------------------------------ ground heights along the stretch
const rc = new THREE.Raycaster(), RO = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);
function groundTargets() {
  const b = B(), box = new THREE.Box3(new THREE.Vector3(Math.min(P0.x, P1.x) - 3, -1e3, Math.min(P0.z, P1.z) - 3), new THREE.Vector3(Math.max(P0.x, P1.x) + 3, 1e3, Math.max(P0.z, P1.z) + 3));
  const out = [], bb = new THREE.Box3();
  const consider = (g) => { if (!g || !g.isObject3D) return; g.updateWorldMatrix(true, true); bb.setFromObject(g); if (bb.intersectsBox(box)) out.push(g); };
  for (const o of b.scene.children) if (o.name && /^zone_/.test(o.name)) consider(o);
  for (const v of (W && W.lm) || []) consider(v);
  return out;
}
function groundAt(x, z, targets) {
  const b = B();
  RO.set(x, 300, z); rc.set(RO, DOWN); rc.far = 420;
  let h = rc.intersectObjects([b.layers.terrain, b.layers.site], true);
  const tY = h.length ? h[0].point.y : 0;
  RO.set(x, tY + 1.15, z); rc.set(RO, DOWN); rc.far = 60;
  h = rc.intersectObjects([b.layers.terrain, b.layers.site, ...targets], true);
  for (const k of h) if (!k.face || k.face.normal.y > 0.35 || k.object.parent === b.layers.terrain) return k.point.y;
  return tY;
}
const STEP = 0.75;
function sampleProfile() {
  const t = groundTargets(), n = Math.ceil(LEN / STEP) + 1, prof = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) { const s = Math.min(LEN, i * STEP); prof[i] = groundAt(P0.x + DX * s, P0.z + DZ * s, t); }
  for (let pass = 0; pass < 2; pass++) for (let i = 1; i < n; i++) prof[i] = (prof[i - 1] + 2 * prof[i] + prof[i + 1]) * 0.25;   // iron out ray jitter
  W.prof = prof; W.profN = n;
}
function heightAtS(s) {
  const f = clamp(s, 0, LEN) / STEP, i = Math.min(W.profN - 1, Math.floor(f)), u = f - i;
  return W.prof[i] * (1 - u) + W.prof[i + 1] * u;
}
const sOf = (x, z) => (x - P0.x) * DX + (z - P0.z) * DZ;
const groundY = (x, z) => heightAtS(sOf(x, z));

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

function build() {
  const b = B(), scene = b.scene, mats = makeMats();
  const group = new THREE.Group(); group.name = 'LOVE'; scene.add(group);
  W = { group, mats, s: 0.5 * LEN, dir: 1, speed: 0, mode: 'walk', turnT: 0, turnFrom: 0, heading: 0, t: 0, tris: 0, hearts: [], heartT: 0, perfN: 0, perfMs: 0, last: 0, fillT: 0, look: [{ t: 2, k: 0 }, { t: 4, k: 0 }] };
  sampleProfile();
  // the hand-built landmark models (and their ground slabs) are promises of groups: sample again once they have resolved
  Promise.all(b.landmarks.map((L) => L.variants && L.variants.day)).then((gs) => { W.lm = gs.filter((g) => g && g.isObject3D); sampleProfile(); }).catch(() => {});
  W.heading = Math.atan2(DX * W.dir, DZ * W.dir);

  W.alain = buildHuman(mats.smooth, ALAIN); W.leslie = buildHuman(mats.smooth, LESLIE);
  W.dog = buildDog(mats.flat); W.dolly = buildCat(mats.flat, DOLLY); W.frank = buildCat(mats.flat, FRANK);
  for (const o of [W.alain.root, W.leslie.root, W.dog.root, W.dolly.root, W.frank.root]) group.add(o);
  W.alain.jw = [0, 0]; W.leslie.jw = [0, 0];
  W.agents = [  // animals follow slots in the couple's frame: l = along the road normal (+ = road side), f = along the walk direction
    { o: W.dog, kind: 'dog', l: -1.1, f: 0.5, K: 2.6, vmax: 2.2, x: 0, z: 0, h: 0, v: 0, hy: 0 },
    { o: W.dolly, kind: 'cat', l: -0.02, f: 0.62, K: 3.4, vmax: 2.6, x: 0, z: 0, h: 0, v: 0, hy: 0 },
    { o: W.frank, kind: 'cat', l: 0.6, f: 0.32, K: 3.2, vmax: 2.6, x: 0, z: 0, h: 0, v: 0, hy: 0 },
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
  // re-sample once the whole map is in (landmark slabs may raise the ground)
  if (!(window.__ALL_LOADED__ && window.__ALL_LOADED__())) {
    const iv = setInterval(() => { if (window.__ALL_LOADED__ && window.__ALL_LOADED__()) { clearInterval(iv); try { sampleProfile(); } catch (e) { /* keep the old profile */ } } }, 1000);
  }
  W.last = performance.now();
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
function wristLocal(h, t, out) {   // the joined-hands point (a little above the hand centre) in this human's root-local space
  const a = W.alain, my = _gy + 0.945 + Math.sin(a.gait * 2) * 0.01 * _walkAmt, sw = Math.sin(a.gait) * 0.04 * _walkAmt;
  _v.set(_cx + N.x * 0.012 * h.side + _tx * (sw + 0.17) - h.wx, my - _gy, _cz + N.z * 0.012 * h.side + _tz * (sw + 0.17) - h.wz);
  const k = 1 / h.root.scale.x;
  return out.set((_v.x * _ch - _v.z * _sh) * k, _v.y * k, (_v.x * _sh + _v.z * _ch) * k);
}
function poseHuman(h, o, adv, Lk, dt, t, isLeslie) {
  const dxw = o.wx - h.wx, dzw = o.wz - h.wz, dxl = dxw * _ch - dzw * _sh, dzl = dxw * _sh + dzw * _ch, inner = dxl > 0 ? 1 : 0, k = Math.min(1, dt * 7);
  h.jw[0] += ((inner === 0 ? 1 : 0) - h.jw[0]) * k; h.jw[1] += ((inner === 1 ? 1 : 0) - h.jw[1]) * k;
  const want = lookTarget(Lk, dt, Math.atan2(dxl, dzl) / 1.2);       // now and then a glance at each other
  h.headYaw += (want - h.headYaw) * Math.min(1, dt * 5); h.headPitch += ((Lk.k ? -0.04 : 0) - h.headPitch) * Math.min(1, dt * 4);
  animateHuman(h, dt, adv, _walkAmt, t);                              // legs, head, hair
  wristLocal(h, t, _tJ);
  for (let i = 0; i < 2; i++) {
    freeHand(h, i, _tF);
    if (isLeslie) _tF.set((i ? 1 : -1) * (h.shW + 0.12), 1.0 + (h.pelvisY - 0.92), 0.2 + Math.sin(t * 1.6 + i) * 0.01);   // Leslie's outer hand holds the leash
    h.armT[i].lerpVectors(_tF, _tJ, h.jw[i]);
  }
  solveArms(h);
}
function placeHuman(h, side, hd) {   // side +1 = road side
  const px = _cx + N.x * HALF * side, pz = _cz + N.z * HALF * side;
  h.root.position.set(px, _gy, pz); h.root.rotation.y = hd; h.wx = px; h.wz = pz; h.side = side;
}
function poseCouple(dt, t, cx, cz, gy, tx, tz, hd) {
  _sh = Math.sin(hd); _ch = Math.cos(hd); _cx = cx; _cz = cz; _gy = gy; _tx = tx; _tz = tz;
  _walkAmt = W.mode === 'turn' ? 0.45 : smooth(0.04, 0.7, W.speed);
  const turn = W.mode === 'turn', a = W.alain, l = W.leslie;
  placeHuman(a, 1, hd); placeHuman(l, -1, hd);
  poseHuman(a, l, turn ? 3.6 * dt : W.speed * dt * Math.PI * 2 / 1.25, W.look[0], dt, t, false);
  poseHuman(l, a, turn ? 3.6 * dt : W.speed * dt * Math.PI * 2 / 1.12, W.look[1], dt, t, true);
}
function tick(now) {
  requestAnimationFrame(tick);
  if (!W) return;
  const p0 = performance.now(), dt = Math.min(0.05, (now - W.last) / 1000); W.last = now; W.t += dt;
  const b = B(), t = W.t;
  // --- couple along the line
  if (W.mode === 'walk') {
    const remaining = W.dir > 0 ? LEN - W.s : W.s;
    const target = SPEED * smooth(0.0, 1.6, remaining);
    W.speed += (target - W.speed) * Math.min(1, dt * (target < W.speed ? 2.5 : 1.2));
    W.s += W.dir * W.speed * dt;
    if (remaining < 0.08 && W.speed < 0.25) { W.mode = 'turn'; W.turnT = 0; W.turnFrom = W.heading; W.dir *= -1; W.speed = 0; W.s = clamp(W.s, 0, LEN); }
  } else {
    W.turnT += dt;
    const u = smooth(0, 2.4, W.turnT);
    W.heading = W.turnFrom + Math.PI * u;
    if (W.turnT >= 2.4) { W.mode = 'walk'; W.heading = Math.atan2(DX * W.dir, DZ * W.dir); }
  }
  if (W.mode === 'walk') W.heading += angWrap(Math.atan2(DX * W.dir, DZ * W.dir) - W.heading) * Math.min(1, dt * 6);
  const cx = P0.x + DX * W.s, cz = P0.z + DZ * W.s, gy = heightAtS(W.s);
  const tx = DX * W.dir, tz = DZ * W.dir;                                    // travel direction
  const vx = tx * W.speed, vz = tz * W.speed;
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

  const hd = W.heading;
  poseCouple(dt, t, cx, cz, gy, tx, tz, hd);
  W.blobs.alain.position.set(W.alain.wx, gy + 0.03, W.alain.wz); W.blobs.leslie.position.set(W.leslie.wx, gy + 0.03, W.leslie.wz);

  // --- animals
  stepAnimals(dt, t, cx, cz, gy, tx, tz, vx, vz);
  // --- leash from Leslie's free hand to Rigby's collar
  const l = W.leslie, lh = l.jw[0] > l.jw[1] ? 1 : 0;     // the arm that is not joined
  const hand = l.hands[lh]; hand.updateWorldMatrix(true, false); const hp = _hp.copy(hand.localToWorld(_v.set(0, -0.06, 0.02)));
  const col = _col.copy(dogCollar(W.dog, _v2));
  const chord = hp.distanceTo(col), slack = 1.25, sag = Math.sqrt(Math.max(0.0004, 3 * chord * Math.max(0, slack - chord) / 8));
  const pos = W.leash.geometry.attributes.position;
  for (let i = 0; i < 14; i++) { const u = i / 13, k = 4 * u * (1 - u); pos.setXYZ(i, lerp(hp.x, col.x, u), lerp(hp.y, col.y, u) - sag * k, lerp(hp.z, col.z, u)); }
  pos.needsUpdate = true;
  W.perfN++; W.perfMs += performance.now() - p0;
}

function stepAnimals(dt, t, cx, cz, gy, tx, tz, vx, vz) {
  for (let k = 0; k < 3; k++) {
    const A = W.agents[k], o = A.o;
    if (!A.init) { A.x = cx + N.x * A.l + tx * A.f; A.z = cz + N.z * A.l + tz * A.f; A.h = W.heading; A.init = true; A.hopT = 0; A.hopNext = rand(5, 10); A.hy = 0; }
    // slot: in the couple's frame, a little wander
    const wl = Math.sin(t * 1.3 + k * 2) * 0.07, wf = Math.sin(t * 0.9 + k) * 0.1;
    const sx = cx + N.x * (A.l + wl) + tx * (A.f + wf), sz = cz + N.z * (A.l + wl) + tz * (A.f + wf);
    let dx = sx - A.x, dz = sz - A.z; const dist = Math.hypot(dx, dz);
    let vxd = vx + dx * A.K, vzd = vz + dz * A.K; const vm = Math.hypot(vxd, vzd);
    const cap = A.vmax * (dist > 1.0 ? 1.2 : 1);
    if (vm > cap) { vxd *= cap / vm; vzd *= cap / vm; }
    const spd = Math.hypot(vxd, vzd), cur = A.v; A.v += (spd - cur) * Math.min(1, dt * 8);
    A.x += vxd * dt; A.z += vzd * dt;
    // heading: where we are going; near the slot and nearly still: where the couple faces
    const want = A.v > 0.18 ? Math.atan2(vxd, vzd) : W.heading;
    A.h += angWrap(want - A.h) * Math.min(1, dt * (A.kind === 'dog' ? 5 : 9));
    // hops: now and then, and when lagging behind
    if (A.kind === 'cat') {
      if (A.hopT <= 0) { A.hopNext -= dt; if (A.hopNext < 0 || (dist > 1.1 && A.hopNext < 6)) { A.hopT = 0.0001; A.hopNext = rand(6, 12); } }
      else { A.hopT += dt; if (A.hopT > 0.5) A.hopT = 0; }
    }
    const hopY = A.hopT > 0 ? 0.16 * Math.sin(Math.PI * A.hopT / 0.5) : 0;
    const y = groundY(A.x, A.z) + hopY;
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
function go() {
  const b = B();
  if (!W) { try { build(); } catch (e) { console.error('love', e); return; } }
  const btn = document.getElementById('btnWalk');
  if (btn && btn.classList.contains('on')) window.__SET_WALK__(false);
  const tx = DX * W.dir, tz = DZ * W.dir, cx = P0.x + DX * W.s, cz = P0.z + DZ * W.s, gy = heightAtS(W.s);
  const ahead = 1.5 * SPEED;                                                // they walk a bit while the camera flies
  const px = cx + tx * ahead, pz = cz + tz * ahead;
  const target = [px, gy + 0.85, pz], pos = [px + N.x * 7 + tx * 4.5, gy + 3.2, pz + N.z * 7 + tz * 4.5];   // from the road side: the sidewalk's other side is buildings and walls
  b.flyTo(pos, target, 1500);
  following = true; fly = { until: performance.now() + 1550 }; W.followT = 0; W.heartT = 0;
  for (const h of W.hearts) { h.sp.visible = false; h.t = 9; }
  W.fillT = 0;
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
  // slow orbit
  const ox = cam.position.x - ctl.target.x, oz = cam.position.z - ctl.target.z, a = 0.5 * 0.18 * Math.cos(0.18 * W.followT) * dt, c = Math.cos(a), s = Math.sin(a);   // sways +-0.5 rad, never round to the building side
  cam.position.x = ctl.target.x + ox * c - oz * s; cam.position.z = ctl.target.z + ox * s + oz * c;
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
    h.sp.position.set(cx + N.x * h.x + h.z * 0.3 + Math.sin(h.ph + h.t * 2) * 0.08, gy + 1.95 + h.t * 0.55, cz + N.z * h.x);
    h.sp.scale.setScalar(h.sz * (0.6 + 0.4 * smooth(0, 0.2, u)));
    h.sp.material.opacity = 0.85 * smooth(0, 0.12, u) * (1 - smooth(0.6, 1, u)) * Math.min(1, W.heartVis);
  }
}

window.__LOVE__ = { trigger: loveMode, get world() { return W; }, spot: { P0, P1, LEN, N }, heightAtS: (s) => heightAtS(s), perf: () => ({ n: W.perfN, ms: W.perfMs / Math.max(1, W.perfN) }), perfReset: () => { W.perfN = 0; W.perfMs = 0; }, groundY: (x, z) => groundY(x, z) };
