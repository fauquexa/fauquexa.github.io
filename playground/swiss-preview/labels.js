// Place and peak annotations (swissNAMES3D, (c) swisstopo), built offline by tools/labels_build.py. The small names are left out here (MIN_R).
// HTML overlay: one absolutely positioned element per shown label, moved with transform/opacity only (no layout per frame).
// - visibility radius per label (its rank): big peaks from 60 km, hamlets from 2 km; smooth fade + scale by distance
// - screen-space collision, highest rank wins, losers fade out; at most MAX_SHOWN labels at once
// - occlusion: WebGL2 occlusion queries of the label anchor against the frame's depth buffer (asynchronous, a few
//   dozen 1-px points per frame, round-robin), so labels behind a ridge fade out. Call update() right after render().
import * as THREE from 'three';
import { E0, N0 } from './geo.js?v=c1227a';

const BASE = new URL('./data/labels/', import.meta.url);
const PEAK = 0, PASS = 1, TOWN = 2, HUT = 3, GLACIER = 4, LAKE = 5, VALLEY = 6;
const MAX_CAND = 160, MAX_SHOWN = 56, Q_PER_FRAME = 24;
// least visibility radius (m) to be shown, per class: drops single farms and field names, small hills, restaurants, side gullies
const MIN_R = [2500, 0, 5000, 2500, 0, 0, 3000];
const EXT = [0, 18, 36, 54];                    // extra leader lengths (px) a peak may use to dodge a collision
const LIFT = [14, 10, 28, 12, 25, 6, 60];        // occlusion test point above the anchor (m), per class
const FONT = 'Inter, "SF Pro Text", system-ui, "Segoe UI", Roboto, sans-serif';

const CSS = `
#lbl { position: fixed; inset: 0; z-index: 5; pointer-events: none; overflow: hidden; contain: strict; font-family: ${FONT}; -webkit-font-smoothing: antialiased; }
#lbl { transition: opacity .3s ease, visibility 0s; }
#lbl.off { opacity: 0; visibility: hidden; transition: opacity .3s ease, visibility 0s .3s; }
#lbl .l { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform, opacity; white-space: nowrap; color: #fff; }
#lbl .b { position: absolute; left: 0; bottom: 0; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; }
#lbl .pk .t { font-weight: 600; font-size: 11px; letter-spacing: .01em; line-height: 1.1;
  text-shadow: 0 0.5px 1.5px rgba(0,0,0,.6), 0 0 6px rgba(0,0,0,.3); }
#lbl .pk.big .t { font-size: 12.5px; }
#lbl .pk .e { font-weight: 400; font-size: 9.5px; opacity: .85; line-height: 1.2; margin-top: 0; font-variant-numeric: tabular-nums;
  text-shadow: 0 0.5px 1.5px rgba(0,0,0,.65), 0 0 5px rgba(0,0,0,.3); }
#lbl .pk .s { width: 0.75px; background: linear-gradient(rgba(255,255,255,.8), rgba(255,255,255,.3)); margin-top: 3px; }
#lbl .pk .m { width: 0; height: 0; border-left: 3.5px solid transparent; border-right: 3.5px solid transparent; border-bottom: 5px solid #fff;
  filter: drop-shadow(0 0 1px rgba(0,0,0,.5)); margin-bottom: -1px; }
#lbl .pk.pass .m { width: 5px; height: 5px; border: 1.25px solid #fff; border-radius: 50%; background: rgba(0,0,0,.25); margin-bottom: -3px; }
#lbl .tw .p { font-weight: 600; font-size: 12px; padding: 3px 9px 3.5px; border-radius: 999px; line-height: 1.15;
  background: rgba(16,20,27,.58); border: 1px solid rgba(255,255,255,.16); box-shadow: 0 2px 10px rgba(0,0,0,.22); }
#lbl .tw.r1 .p { font-size: 13.5px; padding: 4px 11px 4.5px; }
#lbl .tw.r0 .p { font-size: 15.5px; padding: 4px 12px 5px; letter-spacing: .01em; }
#lbl .tw.r3 .p { font-size: 11px; font-weight: 500; padding: 2px 7px 2.5px; background: rgba(16,20,27,.48); }
#lbl .tw .d { width: 6px; height: 6px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1.5px rgba(16,20,27,.75); margin: 5px 0 -3px; }
#lbl .ht .p { font-weight: 500; font-size: 11px; padding: 2px 7px 2.5px 6px; border-radius: 6px; background: rgba(16,20,27,.5); line-height: 1.15; }
#lbl .ht .p i { font-style: normal; opacity: .7; font-weight: 400; margin-left: 5px; }
#lbl .ht .p::before { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 1.5px; background: #e8553f; margin-right: 5px; vertical-align: 1px; }
#lbl .ht .d { width: 1px; height: 8px; background: rgba(255,255,255,.7); }
#lbl .wa .b { bottom: auto; top: 0; transform: translate(-50%, -50%); }
#lbl .wa .t { font-style: italic; font-weight: 600; font-size: 12px; letter-spacing: .02em; color: #1d5a94;
  text-shadow: 0 0 2px rgba(255,255,255,.95), 0 0 5px rgba(255,255,255,.7), 0 0 9px rgba(235,245,255,.45); }
#lbl .wa.lake .t { color: #b8e0ff; font-size: 13px; font-weight: 500; text-shadow: 0 1px 2px rgba(0,25,50,.65), 0 0 8px rgba(0,25,50,.3); }
#lbl .wa.big .t { font-size: 14px; }
#lbl .wa.vl .t { font-style: normal; font-weight: 500; font-size: 10.5px; letter-spacing: .2em; text-transform: uppercase; color: rgba(255,255,255,.85);
  text-shadow: 0 0.5px 1.5px rgba(0,0,0,.6), 0 0 5px rgba(0,0,0,.2); }
`;

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Labels {
  constructor(renderer, opts = {}) {
    this.renderer = renderer;
    this.on = opts.visible !== false;
    this.all = [];                       // every loaded label
    this.tiles = new Map();              // key -> array of labels (or 'loading')
    this.live = new Set();                // labels whose element is visible now
    this.index = null; this.frame = 0; this.cand = []; this.tPrev = performance.now();
    this.stats = { loaded: 0, cand: 0, shown: 0, occluded: 0, queries: 0, ms: 0 };
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.root = document.createElement('div'); this.root.id = 'lbl'; document.body.appendChild(this.root);
    this.root.classList.toggle('off', !this.on);
    this.ctx = document.createElement('canvas').getContext('2d');
    this._dir = new THREE.Vector3(); this._v = new THREE.Vector4(); this._m = new THREE.Matrix4();
    this.initGL();
    const first = (n) => Promise.all([this.load('index.json'), this.load('major.json')]).then(([ix, major]) => { this.add(major); this.index = ix; })
      .catch((e) => { console.warn('labels', e); return new Promise((ok) => setTimeout(ok, 3000)).then(() => (n > 0 ? first(n - 1) : null)); });
    this.ready = first(20);
    // own toggle: key L and the panel checkbox (if present)
    const chk = document.getElementById('chkLabels');
    if (chk) { chk.checked = this.on; chk.addEventListener('change', () => this.setVisible(chk.checked)); }
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.key.toLowerCase() !== 'l' || e.ctrlKey || e.metaKey) return;
      this.setVisible(!this.on); if (chk) chk.checked = this.on;
    });
  }

  // ahead of the map tiles, and never waiting for ever: a request that hangs is given up after 12 s and asked again
  load(f) { return fetch(new URL(`${f}?v=2`, BASE), { priority: 'high', signal: AbortSignal.timeout?.(12000) }).then((r) => { if (!r.ok) throw new Error(`${f} ${r.status}`); return r.json(); }); }
  hide(L) { this.live.delete(L); if (L.el && L.lastO !== 'h') { L.el.style.visibility = 'hidden'; L.lastO = 'h'; } }
  setVisible(on) { this.on = on; this.root.classList.toggle('off', !on); }

  add(rows) {
    const out = [];
    for (const r of rows) { if (r[5] < MIN_R[r[1]]) continue;
      const L = { name: r[0], c: r[1], E: r[2], N: r[3], z: r[4], r: r[5], h: r[6], x: r[2] - E0, wz: -(r[3] - N0),
        el: null, a: 0, tgt: 0, sx: 0, sy: 0, d: 1e9, f: 0, pr: 0, vis: false, w: 0, hh: 0,
        q: null, qPend: false, qT: -1, occ: false, occKnown: false, occN: 0, won: false };
      this.all.push(L); out.push(L);
    }
    this.stats.loaded = this.all.length;
    return out;
  }

  // ---------- tiles near the camera ----------
  updateTiles(E, N) {
    const ix = this.index; if (!ix) return;
    const T = ix.tile, R = ix.tileR;
    for (let i = Math.floor((E - R) / T); i <= Math.floor((E + R) / T); i++)
      for (let j = Math.floor((N - R) / T); j <= Math.floor((N + R) / T); j++) {
        const k = `${i}-${j}`;
        if (!ix.tiles[k] || this.tiles.has(k)) continue;
        this.tiles.set(k, 'loading');
        this.load(`t/${k}.json`).then((rows) => {
          if (this.tiles.get(k) === 'loading') this.tiles.set(k, this.add(rows));
        }).catch(() => setTimeout(() => this.tiles.delete(k), 2000));   // asked again after a pause
      }
    // drop far tiles (keeps memory flat on long flights)
    if (this.frame % 120 === 0) for (const [k, arr] of this.tiles) {
      if (arr === 'loading') continue;
      const [i, j] = k.split('-').map(Number), cx = (i + 0.5) * T, cy = (j + 0.5) * T;
      if (Math.hypot(cx - E, cy - N) < R * 1.8 + T) continue;
      const dead = new Set(arr);
      for (const L of arr) { L.dead = true; this.live.delete(L); if (L.el) L.el.remove(); if (L.q) this.gl.deleteQuery(L.q); }
      this.all = this.all.filter((L) => !dead.has(L)); this.cand = this.cand.filter((L) => !L.dead); this.tiles.delete(k);
      this.stats.loaded = this.all.length;
    }
  }

  // ---------- candidate selection (every few frames) ----------
  // what lies behind the camera takes no place in the list (it is chosen anew several times a second, in turns too)
  select(cam) {
    const c = [], D = this._dir;
    for (const L of this.all) {
      const dx = L.x - cam.x, dz = L.wz - cam.z, dy = L.z - cam.y;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy);
      L.d = d;
      if ((d < L.r * 1.02 && d > 40 && dx * D.x + dy * D.y + dz * D.z > 0) || L.a > 0.002) c.push(L);
    }
    c.sort((a, b) => b.r - a.r);
    if (c.length > MAX_CAND) c.length = MAX_CAND;   // the ones cut off here are hidden by update()
    this.cand = c;
  }

  // ---------- DOM ----------
  makeEl(L) {
    const el = document.createElement('div');
    const big = L.r > 40000, esc = (s) => s.replace(/[&<]/g, (m) => (m === '&' ? '&amp;' : '&lt;'));
    let html, cls;
    if (L.c === PEAK || L.c === PASS) {
      const stem = L.c === PASS ? 8 : big ? 24 : L.r > 12000 ? 18 : 12;
      cls = `l pk${big ? ' big' : ''}${L.c === PASS ? ' pass' : ''}`;
      html = `<div class="b"><div class="t">${esc(L.name)}</div><div class="e">${L.h} m</div><div class="s" style="height:${stem}px"></div><div class="m"></div></div>`;
      L.stem = stem;
    } else if (L.c === TOWN) {
      const rk = L.r >= 30000 ? 0 : L.r >= 16000 ? 1 : L.r >= 5000 ? 2 : 3;
      cls = `l tw r${rk}`; L.rk = rk;
      html = `<div class="b"><div class="p">${esc(L.name)}</div><div class="d"></div></div>`;
    } else if (L.c === HUT) {
      cls = 'l ht';
      html = `<div class="b"><div class="p">${esc(L.name)}${L.h ? `<i>${L.h} m</i>` : ''}</div><div class="d"></div></div>`;
    } else {
      cls = `l wa${L.c === LAKE ? ' lake' : L.c === VALLEY ? ' vl' : ''}${L.r > 30000 ? ' big' : ''}`;
      html = `<div class="b"><div class="t">${esc(L.name)}</div></div>`;
    }
    el.className = cls; el.innerHTML = html; el.style.opacity = '0';
    this.root.appendChild(el);
    // box relative to the anchor (unscaled CSS px), measured once
    const b = el.firstChild, w = b.offsetWidth, h = b.offsetHeight;
    if (L.c >= GLACIER) { L.bx0 = -w / 2; L.bx1 = w / 2; L.by0 = -h / 2; L.by1 = h / 2; }
    else { L.bx0 = -w / 2; L.bx1 = w / 2; L.by0 = -h; L.by1 = 2; }
    if (L.c === PEAK || L.c === PASS) {
      // peaks: the text block and the summit marker collide separately (the thin leader does not), so a crowded
      // summit can lift its name on a longer leader line instead of losing it
      L.th = b.children[0].offsetHeight + b.children[1].offsetHeight + 1;
      L.sEl = b.children[2]; L.ext = 0; L.extA = 0; L.extW = -1;
    }
    L.el = el; L.lastT = ''; L.lastO = '';
  }

  // ---------- occlusion queries (raw WebGL2, after the main render) ----------
  initGL() {
    const gl = this.renderer.getContext();
    this.gl = gl;
    if (!(gl instanceof WebGL2RenderingContext)) { this.noOcc = true; return; }
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nuniform vec4 uClip;\nvoid main(){ gl_Position = uClip; gl_PointSize = 2.0; }'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float;\nout vec4 o;\nvoid main(){ o = vec4(1.0); }'));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { this.noOcc = true; return; }
    this.prog = p; this.uClip = gl.getUniformLocation(p, 'uClip'); this.vao = gl.createVertexArray();
  }

  runQueries(cam, VP, list) {
    const gl = this.gl; let n = 0;
    // collect finished results
    for (const L of list) {
      if (!L.qPend) continue;
      if (!gl.getQueryParameter(L.q, gl.QUERY_RESULT_AVAILABLE)) continue;
      const vis = gl.getQueryParameter(L.q, gl.QUERY_RESULT) > 0;
      L.qPend = false; if (L.qOld) { L.qOld = false; continue; }   // asked from another place
      if (!L.occKnown) { L.occKnown = true; L.occ = !vis; L.occN = 0; }
      else if (L.occ === vis) { if (++L.occN >= 2) { L.occ = !vis; L.occN = 0; } }   // two agreeing results to flip
      else L.occN = 0;
    }
    // issue new ones: oldest first among on-screen candidates
    const todo = list.filter((L) => L.onScr && !L.qPend).sort((a, b) => a.qT - b.qT);
    if (!todo.length) return 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.colorMask(false, false, false, false);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
    const v = this._v;
    for (const L of todo) {
      if (n >= Q_PER_FRAME) break;
      // test point: anchor + lift, pulled toward the camera so the terrain's own surface (coarse LOD) does not hide it
      let px = L.x, py = L.z + LIFT[L.c], pz = L.wz;
      const dx = cam.x - px, dy = cam.y - py, dz = cam.z - pz, d = Math.hypot(dx, dy, dz);
      const k = Math.min(0.5, 25 / d + 0.012);
      px += dx * k; py += dy * k; pz += dz * k;
      const hx = px - cam.x, hz = pz - cam.z; py -= (hx * hx + hz * hz) / 12742000;   // same Earth curvature as the shaders
      v.set(px, py, pz, 1).applyMatrix4(VP);
      if (v.w <= 0) continue;
      if (!L.q) L.q = gl.createQuery();
      gl.uniform4f(this.uClip, v.x, v.y, Math.min(v.z, v.w * 0.99999), v.w);
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, L.q);
      gl.drawArrays(gl.POINTS, 0, 1);
      gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      L.qPend = true; L.qT = this.frame; n++;
    }
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.bindVertexArray(null);
    this.renderer.resetState();
    return n;
  }

  // ---------- per frame, after renderer.render(scene, camera) ----------
  update(camera) {
    const t0 = performance.now(), dt = Math.min(0.1, (t0 - this.tPrev) / 1000); this.tPrev = t0;
    this.frame++;
    if (!this.on || !this.index) return;
    const cam = camera.position; if (!Number.isFinite(cam.x + cam.y + cam.z)) return;
    this.updateTiles(cam.x + E0, N0 - cam.z);
    // [perf] while the view rotates (scheduler.js sched.turning) the labels shown keep their slots and only follow the
    // projection: no candidate selection, no collision pass, no occlusion queries (no resetState). All of it resumes
    // the frame the turn ends.
    // [perf] It used to wait in the shared job queue: in fast flight or after a respawn 50 map jobs were always ahead of
    // it and the names of the old place stayed for good. It takes a fraction of a millisecond, so it runs here. In a turn
    // the whole pass still runs every 20th frame, otherwise a fighter in one long turn never got new names.
    const S0 = window.sched, spin = !!(S0 && !S0.off && S0.turning), P = this._at || (this._at = new THREE.Vector3(Infinity, 0, 0));
    const jump = !(P.distanceToSquared(cam) < 1e6); P.copy(cam); camera.getWorldDirection(this._dir);
    if (jump) { this.jumpF = this.frame; for (const L of this.all) { L.occKnown = false; L.occ = false; L.occN = 0; L.won = false; L.a = 0; L.qT = -1; if (L.qPend) L.qOld = true; } }   // respawn, new place: nothing known of the old one
    const turning = spin && this.frame % 20 !== 0 && this.frame - (this.jumpF ?? -99) > 40;
    if (jump || (!turning && (spin || this._turned || this.frame % 6 === 1))) this.select(cam);
    this._turned = turning;
    if (!this._wh || this.frame % 30 === 0) this._wh = [this.root.clientWidth, this.root.clientHeight];   // no forced layout per frame
    const [W, H] = this._wh;
    const VP = this._m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const v = this._v, list = this.cand;

    // project + distance fade
    for (const L of list) {
      const dx = L.x - cam.x, dz = L.wz - cam.z, dy = L.z - cam.y;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy); L.d = d;
      v.set(L.x, L.z - (dx * dx + dz * dz) / 12742000, L.wz, 1).applyMatrix4(VP);
      L.onScr = false;
      if (v.w > 0) {
        const nx = v.x / v.w, ny = v.y / v.w;
        L.sx = (nx * 0.5 + 0.5) * W; L.sy = (0.5 - ny * 0.5) * H;
        L.onScr = nx > -1.05 && nx < 1.05 && ny > -1.05 && ny < 1.15;
      }
      // fade in over the outer 25 % of the radius, and out when right on top of it
      L.f = sstep(L.r, L.r * 0.75, d) * sstep(40, 140, d);
      L.sc = 1.06 - 0.16 * Math.min(1, d / L.r);
      L.pr = L.r * (1.25 - 0.35 * Math.min(1, d / L.r)) * (L.won ? 1.35 : 1);   // hysteresis: the current winner keeps its place
    }

    // occlusion
    let nq = 0;
    if (!this.noOcc && !turning) nq = this.runQueries(cam, VP, list);
    let shown = 0;
    if (turning) {   // [perf] keep the winners; one that left the view (or went behind the camera) is hidden at once
      for (const L of list) { if (!L.won) continue; if (L.onScr) shown++; else { L.won = false; L.a = 0; } }
    } else {
    // collision, by priority
    // (a village name right under/next to the camera is not hidden by its own houses and trees)
    const order = list.filter((L) => L.onScr && L.f > 0.02 && (this.noOcc || (L.occKnown && !L.occ) || ((L.c === TOWN || L.c === HUT) && L.d < 1200)));
    order.sort((a, b) => b.pr - a.pr);
    const boxes = [];
    const free = (x0, y0, x1, y1) => {
      for (let i = 0; i < boxes.length; i += 4) if (x0 < boxes[i + 2] && x1 > boxes[i] && y0 < boxes[i + 3] && y1 > boxes[i + 1]) return false;
      return true;
    };
    for (const L of list) L.won = false;
    for (const L of order) {
      if (shown >= MAX_SHOWN) break;
      if (!L.el) this.makeEl(L);
      const s = L.sc, pad = 3;
      if (L.th) {
        // marker (summit triangle) must be free; then the first free leader length, the current one first (hysteresis)
        const mx0 = L.sx - 6, mx1 = L.sx + 6, my0 = L.sy - 8 * s, my1 = L.sy + 2;
        if (!free(mx0, my0, mx1, my1)) continue;
        const x0 = L.sx + L.bx0 * s - pad, x1 = L.sx + L.bx1 * s + pad;
        let got = -1;
        for (const e of [L.ext, ...EXT]) {
          const y0 = L.sy + (L.by0 - e) * s - pad, y1 = y0 + L.th * s + 2 * pad;
          if (free(x0, y0, x1, y1)) { got = e; boxes.push(x0, y0, x1, y1); break; }
        }
        if (got < 0) continue;
        L.ext = got; boxes.push(mx0, my0, mx1, my1); L.won = true; shown++;
        continue;
      }
      const x0 = L.sx + L.bx0 * s - pad, x1 = L.sx + L.bx1 * s + pad, y0 = L.sy + L.by0 * s - pad, y1 = L.sy + L.by1 * s + pad;
      if (!free(x0, y0, x1, y1)) continue;
      boxes.push(x0, y0, x1, y1); L.won = true; shown++;
    }
    }   // [perf] end of the not-turning branch

    // animate + write DOM (transform/opacity only)
    const kIn = 1 - Math.exp(-dt * 3.2), kOut = 1 - Math.exp(-dt * 7);
    let occ = 0;
    for (const L of list) {
      if (L.occ) occ++;
      L.tgt = L.won ? L.f : 0; L.fr = this.frame;
      if (!L.onScr || !(L.a >= 0)) L.a = 0;                    // out of view: gone at once, nothing fades at an old place
      L.a += (L.tgt - L.a) * (L.tgt > L.a ? kIn : kOut);
      if (L.a < 0.004 && (L.tgt === 0 || !L.onScr)) {
        L.a = 0;
        this.hide(L);
        continue;
      }
      if (!L.el) continue; this.live.add(L);
      if (L.sEl) {   // leader length eases to its slot
        L.extA += (L.ext - L.extA) * (1 - Math.exp(-dt * 8));
        const w = Math.round(L.extA * 2) / 2;
        if (w !== L.extW) { L.sEl.style.height = `${L.stem + w}px`; L.extW = w; }
      }
      const s = L.sc * (0.9 + 0.1 * L.a), rise = (1 - L.a) * 6;   // grows and rises into place as it fades in
      const tr = `translate3d(${L.sx.toFixed(1)}px,${(L.sy + rise).toFixed(1)}px,0) scale(${s.toFixed(3)})`;
      if (tr !== L.lastT) { L.el.style.transform = tr; L.lastT = tr; }
      const o = L.a.toFixed(2);
      if (o !== L.lastO) { if (L.lastO === 'h' || L.lastO === '') L.el.style.visibility = 'visible'; L.el.style.opacity = o; L.lastO = o; }
    }
    for (const L of this.live) if (L.fr !== this.frame) { L.a = 0; L.won = false; this.hide(L); }   // no longer a candidate: never left on the screen
    const S = this.stats; S.cand = list.length; S.shown = shown; S.occluded = occ; S.queries = nq;
    S.ms = S.ms * 0.95 + (performance.now() - t0) * 0.05;
  }
}
