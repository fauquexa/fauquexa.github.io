// Frame-rate machinery (perf agent): turn detection for the shared scheduler, frame pacing, the resolution governor and
// GPU warm-up. app.js calls pf.skip() / pf.begin() / pf.end() around its frame; everything else lives here.
//   ?perf=0   all of it off (old behaviour, for A/B)      ?pace=0  no pacing      ?gov=0  no resolution governor
//   ?warm=0   no pre-warm / upload warm-up                 ?dpr=x   fixed pixel ratio (also turns the governor off)
//   ?rs=0.85  force a render scale (tests)                 ?rs=0    never render scaled     ?sharp=0..1 upscale sharpening
import * as THREE from 'three';
import { Clouds, CLOUDS_ON } from './clouds.js?v=c1226p';
import { sched } from './scheduler.js?v=1';

const Q = new URLSearchParams(location.search);
const OFF = Q.get('perf') === '0';
const TURN_DEG_S = 8, TURN_HOLD = 250, STILL_MS = 1200, GOV_FORCE = Q.get('gov') === 'force';   // force: also without user input (tests)
const TRIM_OLD = Q.get('trimold') === '1', WARM_MB = +(Q.get('warmmb') || (TRIM_OLD ? 1600 : 1e5)), WARM_R = +(Q.get('warmr') || 1e9), TRIM = Q.get('trim') !== '0', TRIM_S = 30, KEEP_R = +(Q.get('keepr') || 1500);   // GPU memory cap, see coverSet()
const MSAA_S = +(Q.get('msaa') || 2);   // [perf] Fable opt. 8: 2x MSAA in the scaled main target (render scale < 1): -1.2 to -3.1 ms at 0.85 (benchab g3); ?msaa=4 = before
const GATE1 = Q.get('gate1') !== '0';   // tests: ?gate1=0 = one picture per turn, as before
const SIDE_ALL = Q.get('sideall') === '1';   // tests: pre-upload all round, as before
const TILE_TEX = ['map', 'relief', 'mask', 'lc'];
const PIN = !OFF && Q.get('pin') !== '0', STUB = !OFF && Q.get('stub') !== '0', STUB_TEX = ['map', 'relief', 'mask'], GATE = !OFF && Q.get('gate') !== '0';   // keep every compiled program (pinPrograms)
// integrated GPUs (shared memory, ~2-4 TFLOPS): start at render scale 0.85. Arc A-series cards are discrete.
function isIGPU(r) {
  try { const gl = r.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'), s = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '';
    return /Intel|Iris|UHD|Radeon\(TM\) (Graphics|\d{3}M)|Vega \d+ Graphics|Mali|Adreno|PowerVR/i.test(s) && !/Arc\(TM\) A\d{3}/i.test(s); } catch (e) { return false; }
}
// bilinear upscale + RCAS-style sharpening (AMD FidelityFX RCAS lobe: negative cross weights limited so nothing rings or
// clips). Reads and writes display-encoded values: the main pass already tone-mapped and sRGB-encoded them.
const UP_VERT = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const UP_FRAG = /* glsl */`
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uSharp;
varying vec2 vUv;
void main() {
  vec3 e = texture2D(tSrc, vUv).rgb;
  vec3 b = texture2D(tSrc, vUv + vec2(0.0, uTexel.y)).rgb, h = texture2D(tSrc, vUv - vec2(0.0, uTexel.y)).rgb;
  vec3 d = texture2D(tSrc, vUv - vec2(uTexel.x, 0.0)).rgb, f = texture2D(tSrc, vUv + vec2(uTexel.x, 0.0)).rgb;
  vec3 mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h));
  vec3 hitMin = min(mn, e) / max(4.0 * mx, vec3(1e-4));
  vec3 hitMax = (1.0 - max(mx, e)) / min(4.0 * mn - 4.0, vec3(-1e-4));
  vec3 lr = max(-hitMin, hitMax);
  float lobe = max(-0.1875, min(max(lr.r, max(lr.g, lr.b)), 0.0)) * uSharp;
  gl_FragColor = vec4((lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0), 1.0);
}`;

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
    // render scale (perf agent, 2026-12-17): the main pass renders into an MSAA target at `scale` x the canvas, one sharpening
    // upscale pass writes the canvas (renderMain). The canvas itself is never resized. iGPUs go to 0.85 at the first trusted
    // input (a real person; scripted headless shots never send one, and navigator.webdriver is false there), the governor then
    // steps 1 / 0.85 / 0.75. 0.85 + sharpen 0.8: see SCRATCH/swiss/perf/shots/vill_rs_zoom.png
    this.rsOn = !OFF && Q.get('rs') !== '0'; this.igpu = isIGPU(this.renderer); this.rsActive = false;
    this.sharp = Q.has('sharp') ? +Q.get('sharp') : 0.8;
    if (Q.has('rs') && +Q.get('rs') > 0) this.scale = Math.min(1, Math.max(0.5, +Q.get('rs')));
    this.igpuStart = this.rsOn && this.govOn && this.igpu && !Q.has('rs');
    this.turning = false; this.yawRate = 0; this.turnT = -1e9; this.still = false;
    this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(1e9, 0, 0); this._qs = new THREE.Quaternion(); this._ps = new THREE.Vector3(1e9, 0, 0);
    this.lastMove = performance.now(); this.lastInput = 0; this.userActive = false;
    this.lastT = 0; this.acc = 0; this.skipped = 0; this.renderedPrev = false;
    this.gov = { n: 0, t: 0, cpu: 0, low: 0, high: 0, hold: 0, downT: -1e9, trace: [] };
    this.settledCache = false; this.settledF = 0; this.frame = 0;
    this.cpuMs = 0; this.t0 = 0;
    // a real person at the keyboard / mouse (scripted headless shots never send trusted input: no governor there)
    const wake = (e) => {
      this.lastInput = performance.now();
      if (!e.isTrusted) return;
      if (!this.userActive && this.igpuStart && this.scale === 1) { this.scale = 0.85; this.gov.trace.push([+(this.lastInput / 1000).toFixed(1), 0.85, 'igpu']); }
      this.userActive = true;
    };
    for (const ev of ['pointerdown', 'wheel', 'keydown', 'touchstart']) addEventListener(ev, wake, { passive: true, capture: true });
    addEventListener('pointermove', (e) => { if (e.buttons) wake(e); }, { passive: true, capture: true });
    addEventListener('resize', () => { this.basePR = this.renderer.getPixelRatio(); });
    this.warm = { seen: new WeakMap(), list: [], tick: 0, n: 0, compiling: new WeakSet() };
    this.trimTick = 0; this.trimmed = 0; this.trimMB = 0; this.coverMB = 0;
    this.lite = 0; if (this.govOn && this.igpu && !Q.has('gov')) try { this.lite = Math.min(1, +localStorage.getItem('swissLite') || 0); } catch (e) { /* private window */ }
    if (this.warmOn) this.hookTerrain();
    if (GATE) this.hookAdd();
  }

  // ---------- compile gate (hitch agent, 2026-12-17) ----------
  // A mesh added to the scene graph whose material needs a program that does not exist yet would compile + link it
  // synchronously in the first frame that draws it (Intel / D3D11: up to 4 s for the terrain shader variants). Every
  // Object3D.add is watched: such meshes are compiled at once in the background (KHR_parallel_shader_compile, three's
  // compile() creates the program without waiting) and kept hidden until the program reports ready. Meshes whose program
  // already exists are not touched. ?gate=0 = old behaviour.
  hookAdd() {
    const self = this, add0 = THREE.Object3D.prototype.add;
    if (add0.__gate) return;
    // [perf-thrash] only adds into the main scene, outside any offscreen pass: stage.js moves the terrain tiles into its
    // heightmap scene while a heightmap target is bound; gating there compiled the no-tone-mapping variant and hid tiles
    const inMain = (o) => { for (let p = o; p; p = p.parent) if (p === self.scene) return true; return false; };
    const add = function (...objs) { const r = add0.apply(this, objs); if (self.prewarmDone && self.renderer.getRenderTarget() === null && inMain(this)) for (const o of objs) { try { self.gateNew(o); } catch (e) { /* never break an add */ } } return r; };
    add.__gate = true; THREE.Object3D.prototype.add = add;
    this.gateScene = new THREE.Scene(); this.gated = 0; this.gateList = [];
  }
  gateNew(o) {
    // re-adding the same object (stage passes move whole groups between scenes each bake) costs nothing: an object whose
    // subtree was checked is skipped until its child count changes (new descendants are gated by their own add())
    if (o.__gateN === o.children.length) return;
    const r = this.renderer, P = r.properties, wait = [];
    o.traverse((m) => {
      if (!m.isMesh || !m.material || Array.isArray(m.material) || m.renderOrder === -1) return;
      if (P.get(m.material).currentProgram) return;   // drawn / compiled before: nothing new
      let mats; try { mats = r.compile(m, this.camera, this.gateScene); } catch (e) { return; }
      for (const mt of mats) { const p = P.get(mt).currentProgram; if (p && typeof p.isReady === 'function' && !p.isReady()) { wait.push([m, p]); break; } }
    });
    if (!wait.length) { o.__gateN = o.children.length; return; }
    // [perf-thrash] hidden through its layer mask, never through .visible: layers own .visible (terrain shows / hides its
    // tiles every frame) and restoring .visible later could show a tile the owner had hidden meanwhile
    for (const [m] of wait) if (!m.userData.pfGated) { m.userData.pfGated = true; m.userData.pfMask = m.layers.mask; m.layers.mask = 0; }
    this.gated += wait.length;
    const t0 = performance.now();
    const check = () => {
      for (let i = wait.length - 1; i >= 0; i--) { const [m, p] = wait[i]; let ok = true; try { ok = p.isReady(); } catch (e) { ok = true; }
        if (ok || performance.now() - t0 > 10000) { if (m.userData.pfGated) { m.layers.mask = m.userData.pfMask; m.userData.pfGated = false; } wait.splice(i, 1); } }
      if (wait.length) setTimeout(check, 16);
    };
    setTimeout(check, 16);
  }

  // LOD must not follow the governor's scale (that would stream new tiles on every step)
  lodHeight() { return Math.floor(innerHeight * this.basePR * [1, 0.8, 0.64][this.lite || 0]); }   // lite: machines that stay slow (governor)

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
    // last time in the cut (drawn or out-of-view cover) for trim(), every frame (turns too); cover tiles count as used, or
    // a tile leaving the cut while the camera moves would be evicted at once and streamed again moments later
    if (TRIM && (this.frame & 7) === 0 && this.terrain) for (const a of TRIM_OLD ? [this.terrain.drawn] : [this.terrain.drawn, this.terrain.hmCover]) for (const m of a || []) m.userData.pfDrawnT = now;
    if (PIN) this.pinPrograms();
    if (this._uni?.length) this.quickArrays();
    sched.afterFrame();
    this.onFrame?.(this._tb);   // bench.js: per-frame record
    if (this.warmOn && !this.turning && ++this.warm.tick % 30 === 0) this.scanWarm();
    this.governor(now);
  }

  // ---------- program pinning (hitch agent, 2026-12-17) ----------
  // three deletes a WebGL program when the last material using it is disposed (WebGLPrograms.releaseProgram), and the next
  // material of that variant then compiles + links it again, synchronously, in the frame that first draws it. Tile layers
  // dispose their per-tile materials when tiles are evicted (terrain, roads berms, forest shells / impostors, building
  // chunks), so a variant whose last tile left could be rebuilt later. Every program gets one extra reference here and is
  // never deleted (~40 programs, a few MB of driver memory). ?pin=0 = old behaviour.
  // [perf] three flattens and sends every array uniform again for every ground tile (six arrays, some 80 tiles). Within one render call
  // they cannot change, and the program keeps them: sent once per call and program
  quickArrays() {
    const info = this.renderer.info.render;
    this._uni = this._uni.filter((p) => {
      if (!p.isReady?.() || !p.usedTimes) return !!p.usedTimes; let seq; try { seq = p.getUniforms().seq; } catch (e) { return false; }
      for (const u of seq) {
        if (u.__q || !(u.size > 1) || /sampler/i.test(String(u.type)) || !u.cache || ![0x1406, 0x8B50, 0x8B51, 0x8B52].includes(u.type)) continue;
        u.__q = true; const set = u.setValue; let v0 = null, f0 = -1;
        u.setValue = function (gl, v, tex) { if (v === v0 && info.frame === f0) return; v0 = v; f0 = info.frame; set.call(this, gl, v, tex); };
      }
      return false;
    });
  }
  pinPrograms() {
    const P = this.renderer.info.programs; if (!P || P.length === this._pinN) return;
    for (const p of P) if (!p.__pin) { p.__pin = true; p.usedTimes++; }
    this._pinN = P.length; this._uni = P.slice();
  }

  // ---------- resolution governor (Berkeley's rules): render scale 1.0 -> 0.85 -> 0.75 ----------
  // Down after 2 slow 1.5 s windows (< 45 fps) when the GPU is the limit (CPU work well under the frame time), up after 4
  // fast ones (> 57 fps) and 30 s after the last step down. A step reallocates the offscreen target only (renderMain).
  governor(now) {
    const G = this.gov;
    // not before the map has loaded (pre-warm done): loading frames are slow for a while and would step it down for nothing
    if (!this.govOn || this.frozen || !(this.userActive || GOV_FORCE) || !(this.prewarmDone || now > 45000) || document.hidden) { G.n = G.t = G.cpu = 0; this._gl = now; return; }
    const ft = now - (this._gl || now); this._gl = now;
    if (!this.renderedPrev2 || ft > 1500 || ft <= 0) return;   // paced frames do not count (above 250 ms did not either: the slowest machines got no help at all)
    G.n++; G.t += ft; G.cpu += this.cpuMs;
    if (G.t < 1500) return;
    const avg = G.t / G.n, cpu = G.cpu / G.n; G.n = G.t = G.cpu = 0;
    if (G.hold > 0) { G.hold--; return; }
    const gpuB = cpu < avg * 0.6; G.low = avg > 22.2 && gpuB ? G.low + 1 : 0; G.high = avg < 17.5 ? G.high + 1 : 0;
    // [perf] still under 30 fps at the lowest render scale, or held up by the processor (which fewer pixels do not help): the distance
    // gets by with coarser ground tiles, in two steps. Remembered, so that such a machine starts that way the next time
    G.slow = avg > 34 && (!gpuB || this.scale <= 0.751) ? (G.slow || 0) + 1 : 0;
    if (G.slow >= 3 && (this.lite || 0) < 2) { this.setLite((this.lite || 0) + 1, now); G.slow = 0; G.hold = 3; G.trace.push([+(now / 1000).toFixed(1), 'lite' + this.lite, +avg.toFixed(1)]); return; }
    if (this.lite && G.high >= 12 && now - (G.liteT || 0) > 90000) { this.setLite(this.lite - 1, now); G.high = 0; G.hold = 3; return; }
    let s = this.scale;
    const ST = [1, 0.85, 0.75], i = ST.findIndex((v) => s >= v - 1e-3);
    if (!this.rsOn) return;
    if (s > 0.75 && (G.low >= 2 || (avg > 40 && cpu < avg * 0.6))) s = ST[Math.min(ST.length - 1, i + 1)];
    else if (s < 1 && G.high >= 4 && now - G.downT > 30000) s = ST[Math.max(0, i - 1)];
    if (s !== this.scale) {
      if (s < this.scale) G.downT = now;
      this.scale = s; G.low = G.high = 0; G.hold = 1;
      G.trace.push([+(now / 1000).toFixed(1), s, +avg.toFixed(1)]); if (G.trace.length > 40) G.trace.shift();
    }
  }

  setLite(n, now = performance.now()) { this.lite = n; this.gov.liteT = now; sched.standMs = [4, 3, 2.5][n]; try { localStorage.setItem('swissLite', n); } catch (e) { /* private window */ } }

  // ---------- main pass at the render scale (app.js: pf.renderMain instead of renderer.render) ----------
  // The target is flagged isXRRenderTarget with an RGBA8 colour buffer and sRGB colour space: three then builds exactly the
  // programs it builds for the canvas (tone mapping + sRGB encode in the material shaders), so nothing new compiles and the
  // colours match the canvas bit for bit at scale 1. MSAA as on the canvas (alpha-to-coverage trees need it).
  renderMain(scene, camera) {
    const r = this.renderer, s = this.rsOn ? this.scale : 1, vc = CLOUDS_ON && (this.clouds || (this.clouds = new Clouds(r)));   // [clouds] need the depth of the main pass: always through the target
    if (s >= 0.999 && !vc) { this.rsActive = false; r.render(scene, camera); return; }
    const W = r.domElement.width, H = r.domElement.height, w = Math.max(16, Math.round(W * s)), h = Math.max(16, Math.round(H * s));
    let T = this.srt;
    if (!T) {
      const aa = !!r.getContext().getContextAttributes()?.antialias;
      T = this.srt = new THREE.WebGLRenderTarget(w, h, { samples: aa ? MSAA_S : 0,   // [perf] ?msaa=2 A/B (Fable opt. 8)
        depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
      if (vc) { T.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.srt2 = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: false }); this.srt2.texture.internalFormat = 'RGBA8'; }
      T.texture.internalFormat = 'RGBA8'; T.texture.colorSpace = THREE.SRGBColorSpace; T.isXRRenderTarget = true;
      this.upInit();
    } else if (T.width !== w || T.height !== h) { T.setSize(w, h); this.srt2?.setSize(w, h); }
    T.resolveDepthBuffer = !!vc || this.depthResolve !== false;   // labels / lake query read the resolved depth (withSceneDepth)
    r.setRenderTarget(T); r.render(scene, camera); r.setRenderTarget(null);
    if (vc) { vc.render(camera, T, s >= 0.999 ? null : this.srt2); if (s >= 0.999) { this.rsActive = true; return; } }
    const u = this.upMat.uniforms; u.tSrc.value = vc ? this.srt2.texture : T.texture; u.uTexel.value.set(1 / w, 1 / h); u.uSharp.value = this.sharp;
    const ac = r.autoClear; r.autoClear = false; r.render(this.upMesh, this.upCam); r.autoClear = ac;
    this.rsActive = true;
  }
  upInit() {   // the upscale + sharpen quad (also compiled in prewarm, so the first scaled frame links nothing)
    if (this.upMesh) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.upMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uSharp: { value: 0 } }, vertexShader: UP_VERT, fragmentShader: UP_FRAG, depthTest: false, depthWrite: false, toneMapped: false });
    this.upMesh = new THREE.Mesh(g, this.upMat); this.upMesh.frustumCulled = false; this.upMesh.name = 'upscale'; this.upCam = new THREE.OrthographicCamera();
  }
  // raw-WebGL passes after the main pass that test against its depth (labels.js occlusion queries bind the default
  // framebuffer at drawing-buffer size): pointed at the offscreen target while the main pass renders scaled
  withSceneDepth(fn) {
    if (!this.rsActive || !this.srt) return fn();
    const gl = this.renderer.getContext(), fb = this.renderer.properties.get(this.srt).__webglFramebuffer, T = this.srt;
    if (!fb) return fn();
    const bf = gl.bindFramebuffer, vp = gl.viewport;
    gl.bindFramebuffer = function (t, f) { return bf.call(gl, t, f === null ? fb : f); };
    gl.viewport = function (x, y, w, h) { return w === gl.drawingBufferWidth && h === gl.drawingBufferHeight ? vp.call(gl, 0, 0, T.width, T.height) : vp.call(gl, x, y, w, h); };
    try { return fn(); } finally { gl.bindFramebuffer = bf; gl.viewport = vp; bf.call(gl, gl.FRAMEBUFFER, null); vp.call(gl, 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); }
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
      // [perf-thrash] terrain variants that appear only later and not through an add (so the compile gate cannot see
      // them): the far tier (terrain.js farTier() swaps a tile's material to its FAR_TIER twin: a 2.1 s main-thread
      // compile the first time a far tile appears, t_fix2) and roads.js's DoubleSide berm clones of both
      const tm = this.terrain?.group?.children.find((m) => m.material?.isShaderMaterial && m.material.uniforms?.map);
      if (tm) {
        const m0 = tm.userData.matN || tm.material, mk = (defs, side) => new THREE.ShaderMaterial({ uniforms: m0.uniforms, vertexShader: m0.vertexShader, fragmentShader: m0.fragmentShader, side, defines: defs, glslVersion: m0.glslVersion });
        for (const mt of [mk({ ...(m0.defines || {}), FAR_TIER: 1 }, m0.side), mk({ ...(m0.defines || {}) }, THREE.DoubleSide), mk({ ...(m0.defines || {}), FAR_TIER: 1 }, THREE.DoubleSide), ...(+Q.get('midt') > 0 ? [mk({ ...(m0.defines || {}), MID_TIER: 1 }, m0.side), mk({ ...(m0.defines || {}), MID_TIER: 1 }, THREE.DoubleSide)] : [])]) {   // [perf] + the mid tier when on (terrain.js farTier, ?midt=1)
          const pm = new THREE.Mesh(tm.geometry, mt); pm.matrixWorld.copy(tm.matrixWorld); extra.add(pm); parked.push(pm);
        }
      }
      // houses outside the Oberland have a second program (wall patterns, buildings2.js REG)
      const hm = window.buildings?.group?.children.find((m) => m.material?.uniforms?.uVar && !m.material.defines?.REG);
      if (hm) { const m0 = hm.material, pm = new THREE.Mesh(hm.geometry, new THREE.ShaderMaterial({ uniforms: m0.uniforms, vertexShader: m0.vertexShader, fragmentShader: m0.fragmentShader, side: m0.side, defines: { ...m0.defines, REG: 1 } })); extra.add(pm); parked.push(pm); }
      if (this.rsOn) { this.upInit(); jobs.push(compileSafe(r, this.upMesh, this.upCam)); }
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
    sched.add(() => { const t = performance.now(); while (list.length && performance.now() - t < 1.5) { try { const x = list.pop(); if (!x.userData.pfStub) r.initTexture(x); } catch (e) { /* drawn later */ } } return list.length > 0; }, -1, { name: 'initTexture', idle: true });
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
  // GPU memory cap (perf agent, 2026-12-17): at village150 the out-of-view LOD cut is ~1.3 GB of tile textures (328
  // tiles), and undrawn loaded tiles (parents of the cut, tiles left behind by a flight) held another 0.4-1.0 GB; the GPU
  // process reached 7.7 GB private after a fly-through and the 16 GB laptop sat at its commit limit. Now the GPU copy of
  // any terrain tile texture that is neither drawn nor in the pre-upload set for TRIM_S seconds is released
  // (texture.dispose(): the canvas stays, three re-uploads it if the tile is drawn again). The pre-upload set is the cut,
  // nearest first, up to WARM_MB / WARM_R: a 320 MB cap was tried and made a 360 turn upload 400 MB (turn2 p95 79 -> 193
  // ms), so the default only guards extreme views; the cut itself must get smaller per tile (GPU_FINDINGS M2).
  //   ?warmmb=N (default 1600)  ?warmr=m (default none)  ?trim=0 keeps every GPU copy (old behaviour)
  /** [memory] a tile out of view goes to the graphics chip only when a turn could bring it into the picture soon: within 100 degrees of
   *  the view, moved ahead by the turn. All of it at once was 1.3 GB (3 GB in the graphics process) within three seconds of the end of the loading screen */
  soonSeen(b, cam) {
    const f = this._fw || (this._fw = new THREE.Vector3()), x = (b.min.x + b.max.x) / 2 - cam.x, z = (b.min.z + b.max.z) / 2 - cam.z, d = Math.hypot(x, z) || 1, r = Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
    if (d < r) return true; this.camera.getWorldDirection(f); if (Math.hypot(f.x, f.z) < 0.3) return true;
    let a = Math.atan2(x, z) - Math.atan2(f.x, f.z); a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    return a - Math.asin(Math.min(1, r / d)) < 1.75;
  }
  coverSet() {
    const T = this.terrain, cam = this.camera.position, out = new Set(); if (!T?.hmCover) return out;
    const b = this._bx || (this._bx = new THREE.Box3()), list = [];
    for (const m of T.hmCover) { const n = m.userData?.node; if (!n?.box) continue; const d = b.copy(n.box).distanceToPoint(cam); if (d < WARM_R && (d < 1200 || SIDE_ALL || this.soonSeen(n.box, cam))) list.push([d, m]); }
    list.sort((x, y) => x[0] - y[0]);
    let bytes = 0;
    for (const [, m] of list) { const mb = this.tileBytes(m); if (bytes + mb > WARM_MB * 1048576) break; bytes += mb; out.add(m); }
    this.coverMB = bytes / 1048576;
    return out;
  }
  tileBytes(m) {
    let s = 0; const u = m.material?.uniforms; if (!u) return 0;
    for (const k of TILE_TEX) { const t = u[k]?.value, i = t?.isTexture && t.image; if (i) s += (i.width || 0) * (i.height || 0) * (t.isCompressedTexture ? i.depth || 1 : 4) * (t.generateMipmaps || t.mipmaps?.length ? 1.33 : 1); }
    return s;
  }
  // [hitch] trim never touches a tile of the current cut (drawn or out-of-view cover, uncapped: the 1600 MB pre-upload cap
  // made a 360 at village150 re-upload 28-50 tile textures, 34-63 MB, per frame = 250-440 ms frames), nor any tile within
  // KEEP_R of the camera whatever the view direction, nor a tile whose ancestor is in the cut (children waiting for their
  // siblings). [perf-thrash] It never evicts a node either: the loaded tiles outside the cut are the ancestors of the cut
  // (terrain.js only descends through loaded nodes: evicting one made its parent draw instead of the whole subtree until
  // it streamed again: the "map goes low res / holes every few seconds" of 2026-12-18) or descendants of it, which
  // terrain.evict() already drops after 600 unvisited frames. Only GPU copies go, and only those that can be re-uploaded
  // (not stubbed, see stubCanvases).
  trim() {
    const T = this.terrain; if (!TRIM || !T?.group) return;
    if (TRIM_OLD) return;   // [perf] the old capped trim is gone (it crashed the ?trimold=1 A/B): no trim at all
    const P = this.renderer.properties, keep = new Set([...(T.hmCover || []), ...(T.drawn || [])]), now = performance.now(), cam = this.camera.position; let n = 0, bytes = 0;
    const b = this._bx || (this._bx = new THREE.Box3());
    for (const m of T.group.children) {
      if (!m.material?.uniforms || keep.has(m) || m.visible) continue;
      if (!m.userData.pfDrawnT) { m.userData.pfDrawnT = now; continue; }
      if (now - m.userData.pfDrawnT < TRIM_S * 1000) continue;
      const nd = m.userData?.node; let anc = false; for (let a = nd?.parent; a && !anc; a = a.parent) anc = !!a.mesh && keep.has(a.mesh); if (anc) continue;
      if (nd?.box && b.copy(nd.box).distanceToPoint(cam) < KEEP_R) continue; if (T.eye2 && nd?.box && now - 1000 * 3 < (nd.ut || 0)) continue;   // wanted for the next place of cinema mode
      let any = false;
      for (const k of TILE_TEX) { const t = m.material.uniforms[k]?.value; if (t?.isTexture && t.image && !t.userData.pfStub && P.get(t).__webglTexture) { bytes += this.tileBytes({ material: { uniforms: { [k]: { value: t } } } }); t.dispose(); any = true; } }
      if (any) { n++; this.warm.seen.delete(m); }
    }
    if (n) { this.trimmed = (this.trimmed || 0) + n; this.trimMB = (this.trimMB || 0) + bytes / 1048576; }
  }
  // [hitch] the hint and relief 2D canvases of a tile are only the source of its WebGL textures, and Chrome keeps a 2D
  // canvas of this size GPU-backed: every tile held its pixels twice in GPU memory (1.6-1.7 GB of canvases at village150).
  // Once three has uploaded the current version, the canvas is shrunk to 0x0 (frees its backing store) and the texture
  // keeps a {width, height} stub. Such a texture is never disposed while its tile lives (trim evicts the whole tile).
  // ?stub=0 = keep the canvases.
  stubCanvases() {
    const T = this.terrain; if (!STUB || !T?.group) return 0;
    const P = this.renderer.properties; let n = 0;
    for (const m of T.group.children) {
      const u = m.material?.uniforms; if (!u) continue;
      for (const k of STUB_TEX) {
        const t = u[k]?.value, c = t?.image;
        if (!t?.isTexture || t.userData.pfStub || !(c?.data || t.isCompressedTexture && t.mipmaps.length)) continue;
        const p = P.get(t); if (!p.__webglTexture || p.__version !== t.version) continue;
        t.image = { width: c.width, height: c.height, depth: c.depth }; t.mipmaps = []; t.userData.pfStub = true; n++;
        this.stubbed = (this.stubbed || 0) + 1;
      }
      // [memory] the class raster is read on the CPU from z15 on only (fields.js, meadowlife.js)
      const nd = m.userData.node, t = u.lc?.value;
      if (nd && nd.z < 15 && nd.lc && !nd.lc.rv && t?.image?.data) { const p = P.get(t); if (p.__webglTexture && p.__version === t.version) { t.image = { width: t.image.width, height: t.image.height }; t.userData.pfStub = true; nd.lc = null; n++; } }
    }
    return n;
  }
  scanWarm() {
    const W = this.warm;
    this._hmSet = this.coverSet();
    if (++this.trimTick % 4 === 0) this.trim();   // every ~2 s of frames (scanWarm runs every 30th)
    this.stubCanvases();
    if (W.list.length > 200) return;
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
    if (W.list.length > 300) W.list = W.list.filter((o) => o.parent && o.parent.parent);   // [memory] what has been taken away meanwhile must not be kept alive here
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
    const T = this.terrain; if (!T) return;
    // a finished tile that is in view uploads its four canvas textures (with mipmaps) in an after-frame slot before
    // terrain.js marks it ready (state 2), instead of inside the frame that first draws it. Out-of-view tiles are left to
    // the idle warm-up (near ones only): uploading every ring tile cost ~200 MB of texture traffic per turn and GPU memory
    if (typeof T.load === 'function' && !T.load.__sched) {
      const ld = T.load.bind(T), r = this.renderer;
      T.load = async (n) => {
        await ld(n);
        if (!n.mesh || !n.box || !(T.frustum?.intersectsBox(n.box) || T.eye2 && n.box.distanceToPoint(T.eye2.p) < (T.eye2.far || 2000))) return;   // eye2: the place cinema mode goes to next
        // [load] all four in one turn (block formats: a quarter of the bytes), the nearest tiles first. One picture per frame made a
        // finished tile wait 1.5 s and a new place 12-22 s; the tile gives its download slot back meanwhile
        if (GATE1) {
          const d = n.box.distanceToPoint(this.camera.position); T.inflight--;
          try { await sched.gate(d < 1500 ? 3 : 2); let t0 = performance.now(); for (const t of this.texOf(n.mesh?.material, new Set())) { if (!window.life?.hurry && performance.now() - t0 > 12) { await sched.gate(3); t0 = performance.now(); } try { r.initTexture(t); } catch (e) { /* drawn later */ } } } finally { T.inflight++; }
          return;
        }
        for (const t of this.texOf(n.mesh.material, new Set())) { await sched.gate(2); try { r.initTexture(t); } catch (e) { /* drawn later */ } }
      };
      T.load.__sched = true;
    }
  }
}
