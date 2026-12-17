// Frame-rate machinery (perf agent): turn detection for the shared scheduler, frame pacing, the resolution governor and
// GPU warm-up. app.js calls pf.skip() / pf.begin() / pf.end() around its frame; everything else lives here.
//   ?perf=0   all of it off (old behaviour, for A/B)      ?pace=0  no pacing      ?gov=0  no resolution governor
//   ?warm=0   no pre-warm / upload warm-up                 ?dpr=x   fixed pixel ratio (also turns the governor off)
import * as THREE from 'three';
import { sched } from './scheduler.js?v=1';

const Q = new URLSearchParams(location.search);
const OFF = Q.get('perf') === '0';
const TURN_DEG_S = 8, TURN_HOLD = 250, STILL_MS = 1200, GOV_FORCE = Q.get('gov') === 'force';   // force: also without user input (tests)

// renderer.compile() + our own readiness polling (KHR_parallel_shader_compile): never throws, settles within 8 s.
// three's compileAsync throws inside its own setTimeout ("reading 'isReady'") when a material ends up without a program,
// and its promise then never settles (ground agent's t18 run).
function compileSafe(r, obj, cam, target) {
  let mats;
  try { mats = r.compile(obj, cam, target || null); } catch (e) { console.warn('[perf] compile', e); return Promise.resolve(); }
  const t0 = performance.now();
  return new Promise((res) => {
    const check = () => {
      for (const m of mats) { let ok = true; try { const p = r.properties.get(m).currentProgram; ok = !p || typeof p.isReady !== 'function' || p.isReady(); } catch (e) { ok = true; } if (ok) mats.delete(m); }
      if (!mats.size || performance.now() - t0 > 8000) res(); else setTimeout(check, 16);
    };
    check();
  });
}

export class Perf {
  constructor(o) {
    Object.assign(this, o);   // renderer, scene, camera, terrain, stage, reflRT, layers()
    this.sched = sched; window.pf = this;
    this.paceOn = !OFF && Q.get('pace') !== '0';
    this.govOn = !OFF && Q.get('gov') !== '0' && !Q.has('dpr');
    this.warmOn = !OFF && Q.get('warm') !== '0';
    this.frozen = false;                      // bench: no pacing, no governor steps
    this.basePR = this.renderer.getPixelRatio(); this.scale = 1;
    this.turning = false; this.yawRate = 0; this.turnT = -1e9; this.still = false;
    this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(1e9, 0, 0); this._qs = new THREE.Quaternion(); this._ps = new THREE.Vector3(1e9, 0, 0);
    this.lastMove = performance.now(); this.lastInput = 0; this.userActive = false;
    this.lastT = 0; this.acc = 0; this.skipped = 0; this.renderedPrev = false;
    this.gov = { n: 0, t: 0, cpu: 0, low: 0, high: 0, hold: 0, downT: -1e9, trace: [] };
    this.settledCache = false; this.settledF = 0; this.frame = 0;
    this.cpuMs = 0; this.t0 = 0;
    // a real person at the keyboard / mouse (scripted headless shots never send trusted input: no governor there)
    const wake = (e) => { this.lastInput = performance.now(); if (e.isTrusted) this.userActive = true; };
    for (const ev of ['pointerdown', 'wheel', 'keydown', 'touchstart']) addEventListener(ev, wake, { passive: true, capture: true });
    addEventListener('pointermove', (e) => { if (e.buttons) wake(e); }, { passive: true, capture: true });
    addEventListener('resize', () => { this.basePR = this.renderer.getPixelRatio() / this.scale; });
    this.warm = { seen: new WeakMap(), list: [], tick: 0, n: 0, compiling: new WeakSet() };
    if (this.warmOn) this.hookTerrain();
  }

  // LOD must not follow the governor's scale (that would stream new tiles on every step)
  lodHeight() { return Math.floor(innerHeight * this.basePR); }

  // ---------- frame pacing: called first thing in a rAF; true = skip this one ----------
  // Cap at 60 fps on faster panels; when the camera has been still for 1.2 s and nothing is loading, ~30 fps (the
  // grass and water still move). Any input wakes it at once.
  skip() {
    const now = performance.now(), el = this.lastT ? now - this.lastT : 16.7; this.lastT = now;
    if (!this.paceOn || this.frozen || document.hidden) { this.acc = 0; this.renderedPrev = true; return false; }
    const idle = now - this.lastMove > STILL_MS && now - this.lastInput > STILL_MS && this.isSettled();
    const period = idle ? 33.3 : 16.67;
    this.acc = Math.min(this.acc + el, 2 * period);
    if (this.acc < period - 2.5) { this.skipped++; this.renderedPrev = false; return true; }
    this.acc = Math.max(0, this.acc - period);
    return false;
  }
  isSettled() {
    if (this.frame - this.settledF >= 10) { this.settledF = this.frame; try { this.settledCache = !!(window.settled?.() && !this.stage.job && !sched.jobs.some((j) => !j.idle) && !sched.gates.length); } catch (e) { this.settledCache = false; } }
    return this.settledCache;
  }

  // ---------- start of a rendered frame (camera already moved) ----------
  begin(now) {
    this.frame++; this.t0 = performance.now();
    const cam = this.camera, dt = Math.max(1, now - (this._tb || now - 16.7)) / 1000; this._tb = now;
    const dq = Math.min(1, Math.abs(cam.quaternion.dot(this._q)));
    this.yawRate = 2 * Math.acos(dq) * 57.2958 / dt;
    const moved = this._p.distanceToSquared(cam.position) > 1e-4 || dq < 0.9999999;
    if (moved) this.lastMove = now;
    this._q.copy(cam.quaternion); this._p.copy(cam.position);
    if (this.yawRate > TURN_DEG_S) this.turnT = now;
    this.turning = !OFF && now - this.turnT < TURN_HOLD;
    this.still = now - this.lastMove > 300 && now - this.lastInput > 300;
    sched.beginFrame(this.turning, this.still);
    this.renderedPrev2 = this.renderedPrev; this.renderedPrev = true;
    this.onBegin?.();   // bench.js: GPU timer
  }

  // ---------- end of the frame ----------
  end() {
    const now = performance.now(); this.cpuMs = now - this.t0;
    sched.afterFrame();
    this.onFrame?.(this._tb);   // bench.js: per-frame record
    if (this.warmOn && !this.turning && ++this.warm.tick % 30 === 0) this.scanWarm();
    this.governor(now);
  }

  // ---------- resolution governor (Berkeley's rules): 1.0 -> 0.875 -> 0.75 of the base pixel ratio ----------
  // Down after 2 slow 1.5 s windows (< 45 fps) when the GPU is the limit (CPU work well under the frame time), up after 4
  // fast ones (> 57 fps) and 30 s after the last step down. Each step reallocates the canvas once.
  governor(now) {
    const G = this.gov;
    // not before the map has loaded (pre-warm done): loading frames are slow for a while and would step it down for nothing
    if (!this.govOn || this.frozen || !(this.userActive || GOV_FORCE) || !(this.prewarmDone || now > 45000) || document.hidden) { G.n = G.t = G.cpu = 0; this._gl = now; return; }
    const ft = now - (this._gl || now); this._gl = now;
    if (!this.renderedPrev2 || ft > 250 || ft <= 0) return;   // paced or hitch frames do not count
    G.n++; G.t += ft; G.cpu += this.cpuMs;
    if (G.t < 1500) return;
    const avg = G.t / G.n, cpu = G.cpu / G.n; G.n = G.t = G.cpu = 0;
    if (G.hold > 0) { G.hold--; return; }
    G.low = avg > 22.2 && cpu < avg * 0.6 ? G.low + 1 : 0; G.high = avg < 17.5 ? G.high + 1 : 0;
    let s = this.scale;
    if (s > 0.75 && (G.low >= 2 || (avg > 40 && cpu < avg * 0.6))) s = Math.max(0.75, s - 0.125);
    else if (s < 1 && G.high >= 4 && now - G.downT > 30000) s = Math.min(1, s + 0.125);
    if (s !== this.scale) {
      if (s < this.scale) G.downT = now;
      this.scale = s; G.low = G.high = 0; G.hold = 1;
      this.renderer.setPixelRatio(this.basePR * s); this.renderer.setSize(innerWidth, innerHeight);
      G.trace.push([+(now / 1000).toFixed(1), s, +avg.toFixed(1)]); if (G.trace.length > 40) G.trace.shift();
    }
  }

  // ---------- warm-up: nothing compiles or uploads on first sight ----------
  // 1) once at load: every material compiled (main pass and the lake-mirror pass, which renders to a target without tone
  //    mapping and so needs its own programs), hidden layers included; every texture uploaded, a few per frame.
  async prewarm() {
    if (!this.warmOn || this._pw) return; this._pw = true;
    const r = this.renderer, t0 = performance.now(), extra = new THREE.Scene();
    // materials of objects that are not in the scene graph yet (meadow layer templates, cloned into blocks later)
    const M = window.__MEADOW__; const parked = [];
    if (M?.L) for (const k in M.L) { const m = M.L[k].mesh; if (m && !m.parent) { extra.add(m); parked.push(m); } }
    try {
      const jobs = [compileSafe(r, this.scene, this.camera)];
      if (parked.length) jobs.push(compileSafe(r, extra, this.camera, this.scene));
      if (this.reflRT) {
        const prev = r.getRenderTarget(); r.setRenderTarget(this.reflRT);
        jobs.push(compileSafe(r, this.scene, this.camera)); if (parked.length) jobs.push(compileSafe(r, extra, this.camera, this.scene));
        r.setRenderTarget(prev);
      }
      await Promise.all(jobs);
    } catch (e) { console.warn('[perf] prewarm compile', e); }
    for (const m of parked) extra.remove(m);
    const texs = new Set(), tileTex = new Set();
    for (const m of this.terrain.group.children) if (m.material) this.texOf(m.material, tileTex);
    this.scene.traverse((o) => { if (o.material && !o.userData?.node) for (const m of [].concat(o.material)) this.texOf(m, texs); });
    for (const t of tileTex) texs.delete(t);   // shared uniforms (U) stay in, per-tile canvases are left to their first draw
    const list = [...texs];
    sched.add(() => { const t = performance.now(); while (list.length && performance.now() - t < 1.5) { try { r.initTexture(list.pop()); } catch (e) { /* drawn later */ } } return list.length > 0; }, -1, { name: 'initTexture', idle: true });
    this.prewarmMs = performance.now() - t0; this.prewarmDone = true;
    console.log(`[perf] prewarm: ${r.info.programs.length} programs in ${this.prewarmMs.toFixed(0)} ms, ${texs.size} textures queued`);
  }
  texOf(m, out) {
    if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k].value; if (v && v.isTexture && !v.isRenderTargetTexture) out.add(v); }
    for (const k of ['map', 'alphaMap', 'normalMap']) if (m[k]?.isTexture) out.add(m[k]);
    return out;
  }
  // 2) continuously: any mesh whose buffers or textures changed since it was last drawn (tiles loaded behind the camera,
  //    meadow blocks and forest chunks built out of view) is drawn once into a 1x1 viewport with 1 instance / 1 triangle:
  //    that uploads its buffers and textures and binds its program in the scheduler's idle time, not in the frame where
  //    the turn brings it into view. A material without a program is compiled asynchronously first.
  meshKey(m) {
    const g = m.geometry; let k = g.id * 7 + (g.index ? g.index.version : 0) + m.material.version * 13;
    for (const n in g.attributes) { const a = g.attributes[n]; k += (a.isInterleavedBufferAttribute ? a.data.version : a.version) * 31; }
    if (m.isInstancedMesh) k += m.instanceMatrix.version * 37;
    const u = m.material.uniforms; if (u) for (const n in u) { const v = u[n].value; if (v && v.isTexture) k += v.version * 17 + v.id; }
    if (m.material.map) k += m.material.map.version * 17;
    return k;
  }
  scanWarm() {
    const W = this.warm; if (W.list.length > 200) return;
    this._hmSet = new Set(this.terrain?.hmCover || []);
    const fr = this._fr || (this._fr = new THREE.Frustum()), m4 = this._m4 || (this._m4 = new THREE.Matrix4());
    fr.setFromProjectionMatrix(m4.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const visit = (o, vis) => {
      vis = vis && o.visible;
      if (o.isMesh && o.material && !Array.isArray(o.material) && o.material.visible && o.renderOrder !== -1) {
        const g = o.geometry;
        if (g && !(g.isInstancedBufferGeometry && g.instanceCount === 0) && !(o.isInstancedMesh && o.count === 0)) {
          const k = this.meshKey(o), nd = o.userData?.node;
          // hidden terrain tiles are not pre-uploaded (GPU memory), except the out-of-view LOD cut (terrain.hmCover): with the
          // distance-only LOD (ground agent) those are exactly the tiles a turn brings into view
          const far = !!nd && !vis && !(this.terrain?.hmCover && (this._hmSet || (this._hmSet = new Set())).has(o));
          if (!far && W.seen.get(o) !== k) {
            W.seen.set(o, k);
            // the main pass draws it this frame anyway (and uploads whatever changed): nothing to do
            const drawn = vis && (!o.frustumCulled || (g.boundingSphere ? fr.intersectsObject(o) : true));
            if (!drawn) W.list.push(o);
          }
        }
      }
      for (const c of o.children) visit(c, vis);
    };
    visit(this.scene, true);
    if (W.list.length && !W.queued) { W.queued = true; sched.add(() => this.warmStep(), -2, { name: 'warm', idle: true }); }
  }
  warmStep() {
    const W = this.warm, r = this.renderer, t0 = performance.now();
    if (!this.proxy) {
      this.proxy = new THREE.Mesh(); this.proxyI = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 1);
      for (const p of [this.proxy, this.proxyI]) { p.matrixAutoUpdate = false; p.matrixWorldAutoUpdate = false; p.frustumCulled = false; }
      this.vp = new THREE.Vector4(); this.sc = new THREE.Vector4();
    }
    const ac = r.autoClear, st = r.getScissorTest(); r.getViewport(this.vp); r.getScissor(this.sc);
    r.autoClear = false; r.setViewport(0, 0, 1, 1); r.setScissor(0, 0, 1, 1); r.setScissorTest(true);
    let n = 0;
    while (W.list.length && performance.now() - t0 < 1.5) {
      const m = W.list.pop(); if (!m.parent) continue;
      const mp = r.properties.get(m.material);
      if (!mp.currentProgram) {   // never drawn: compile off-thread first, then come back to it
        if (!W.compiling.has(m.material)) { W.compiling.add(m.material); compileSafe(r, m, this.camera, this.scene).finally(() => { W.compiling.delete(m.material); W.seen.delete(m); }); }
        continue;
      }
      const g = m.geometry, P = m.isInstancedMesh ? this.proxyI : this.proxy;
      P.geometry = g; P.material = m.material; P.matrixWorld.copy(m.matrixWorld);
      if (m.isInstancedMesh) { P.instanceMatrix = m.instanceMatrix; P.instanceColor = m.instanceColor; P.count = 1; }
      const ic = g.instanceCount, dr = g.drawRange.count;
      if (g.isInstancedBufferGeometry) g.instanceCount = Math.min(1, ic);
      g.drawRange.count = g.index ? 3 : Math.min(3, dr);
      try { r.render(P, this.camera); } catch (e) { /* skip it */ }
      g.instanceCount = ic; g.drawRange.count = dr; n++;
    }
    r.setScissorTest(st); r.setScissor(this.sc); r.setViewport(this.vp); r.autoClear = ac;
    W.n += n;
    if (!W.list.length) { W.queued = false; return false; }
    return true;
  }

  // terrain tile decode + mesh build (after the .terrain download) waits for the scheduler's after-frame slot: at most one
  // build per 4 frames while turning, the shared budget otherwise. Wraps the instance method, terrain.js is unchanged.
  hookTerrain() {
    const T = this.terrain; if (!T || typeof T.fetchBuf !== 'function' || T.fetchBuf.__sched) return;
    const f = T.fetchBuf.bind(T);
    T.fetchBuf = async (url) => { const b = await f(url); await sched.gate(1); return b; };
    T.fetchBuf.__sched = true;
    // a finished tile that is in view uploads its four canvas textures (with mipmaps) in an after-frame slot before
    // terrain.js marks it ready (state 2), instead of inside the frame that first draws it. Out-of-view tiles are left to
    // the idle warm-up (near ones only): uploading every ring tile cost ~200 MB of texture traffic per turn and GPU memory
    if (typeof T.load === 'function' && !T.load.__sched) {
      const ld = T.load.bind(T), r = this.renderer;
      T.load = async (n) => {
        await ld(n);
        if (!n.mesh || !n.box || !T.frustum?.intersectsBox(n.box)) return;
        await sched.gate(2);
        const set = this.texOf(n.mesh.material, new Set());
        for (const t of set) { try { r.initTexture(t); } catch (e) { /* drawn later */ } }
      };
      T.load.__sched = true;
    }
  }
}
