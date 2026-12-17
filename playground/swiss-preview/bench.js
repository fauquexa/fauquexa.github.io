// ?bench=1: on-device frame-time test for playtests (Alain's Arc iGPU). Waits for loading, then runs
//   still 5 s  ->  turn1 (360 deg, 8 s)  ->  turn2 (the same again)  ->  still8 (8 headings, 0.75 s each)  ->  fly 10 s
// and reports per phase: median / p95 / worst frame interval, frames over 33 ms, CPU and GPU ms, and what ran: tile
// requests and builds, texture and buffer uploads (WebGL calls and MB), program links, light bakes, forest / meadow
// rebuilds, label work, scheduler work, long tasks and GC (approx). A frame-time graph runs live; "copy results" puts a
// text report on the clipboard for the chat. Acceptance (on screen): turn2 median within 10 % of the median standing at the same 8 headings, and
// no tile requests, uploads, links or bakes in turn2 (a second turn must cost what standing costs).
// GPU breakdown (perf agent, 2026-12-17): phase 'gprof' (3 s standing, after 'still') times every run of draws of one layer
// with timer queries and prints a ranked table (ms, %, draws, triangles); ?gprofscale=0.5 repeats it interleaved at half
// resolution and adds the pixel-bound share. ?bphases=still,gprof,ab runs only those phases; ?bab=rs85,refl0,skyfirst,...
// runs live A/B variants (ABBA x2) while standing; 'none' is the noise floor. window.gpuMem() = uploaded GPU memory estimate.
import * as THREE from 'three';

const PH = [['still', '#9aa'], ['turn1', '#e9a23b'], ['turn2', '#5cc8ff'], ['still8', '#8c8'], ['fly', '#d58cff']];
const COL = Object.fromEntries(PH);

export function startBench(ctx) {
  const { renderer, camera, terrain, stage, fly, setFly, pf, Q, lt } = ctx;
  const gl = renderer.getContext();
  // ---------- validity: a broken frame must not produce numbers ----------
  // shader compile / link errors anywhere in the console, a program three marked not runnable, or ground under the view
  // that no drawn terrain tile covers (CPU ray test on a grid of screen points) = INVALID, shown in red, no PASS/FAIL
  const bad = [];
  for (const k of ['error', 'warn']) { const o = console[k]; console[k] = function (...a) { const t = a.map(String).join(' '); if (/Shader Error|VALIDATE_STATUS false|not compiled|ERROR: \d+:\d+|link(ing)? (failed|error)/i.test(t) && bad.length < 8) bad.push(t.split('\n').find((l) => /ERROR|Shader Error|link/i.test(l))?.slice(0, 160) || t.slice(0, 160)); return o.apply(console, a); }; }
  function coverage() {
    const H = (x, z) => terrain.heightAt(x, z), cam = camera.position, dir = new THREE.Vector3();
    let hits = 0, ok = 0;
    for (let j = 0; j < 7; j++) for (let i = 0; i < 12; i++) {
      dir.set(-0.95 + 1.9 * i / 11, -0.95 + 1.3 * j / 6, 0.5).unproject(camera).sub(cam).normalize();
      if (dir.y > -0.002) continue;
      // heightAt() reads drawn tiles only: a ray that meets drawn ground is covered; one that sinks below 555 m (under the
      // lowest ground of the region, Lake Thun 558 m) without meeting any is a hole in the drawn terrain
      let t = 5, res = 0;
      for (let s = 0; s < 140 && t < 40000; s++, t *= 1.07) { const x = cam.x + dir.x * t, z = cam.z + dir.z * t, y = cam.y + dir.y * t, g = H(x, z); if (g != null && y < g) { res = 1; break; } if (y < 555) { res = -1; break; } }
      if (!res) continue;
      hits++; if (res > 0) ok++;
    }
    return { hits, ok, frac: hits ? ok / hits : 1 };
  }
  function validity() {
    const why = [...bad, ...(window.__consoleBad || []).map((t) => t.split('\n').find((l) => /ERROR|Shader Error/.test(l))?.slice(0, 160) || t.slice(0, 160))];   // __consoleBad: errors caught from page start by a test driver
    for (const p of renderer.info.programs || []) if (p.diagnostics && p.diagnostics.runnable === false) why.push(`program not runnable: ${p.name || p.cacheKey?.slice(0, 40)}`);
    for (const m of terrain.drawn) { const cp = renderer.properties.get(m.material).currentProgram; if (cp?.diagnostics?.runnable === false) { why.push('terrain tile program failed'); break; } }
    if (!terrain.drawn.length) why.push('no terrain tiles drawn');
    const c = coverage(); if (c.hits >= 5 && c.frac < 0.95) why.push(`terrain covers ${(c.frac * 100).toFixed(0)} % of the ground in view (${c.ok}/${c.hits} test rays)`);
    return { ok: !why.length, why: [...new Set(why)], cov: c };
  }
  // ---------- UI ----------
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:60;background:rgba(10,12,16,.86);color:#e8e8e8;font:10.5px/1.35 ui-monospace,Consolas,monospace;padding:8px 10px;border-radius:8px;width:min(1060px,calc(100vw - 16px));box-shadow:0 4px 18px rgba(0,0,0,.35)';
  box.innerHTML = '<div style="display:flex;gap:8px;align-items:center;margin-bottom:4px"><b style="font-weight:600">bench</b><span id="bSt" style="flex:1;color:#bbb">waiting for tiles…</span><button id="bCopy" disabled>copy results</button><button id="bAgain" disabled>run again</button><button id="bX">✕</button></div><canvas id="bG" width="1040" height="130" style="width:100%;height:130px;display:block;background:#111;border-radius:4px"></canvas><pre id="bOut" style="margin:6px 0 0;white-space:pre;max-height:44vh;overflow:auto"></pre>';
  document.body.append(box);
  for (const b of box.querySelectorAll('button')) b.style.cssText = 'font:11px ui-monospace,monospace;padding:3px 8px;border-radius:5px;border:1px solid #555;background:#222;color:#eee;cursor:pointer';
  const st = box.querySelector('#bSt'), out = box.querySelector('#bOut'), cv = box.querySelector('#bG'), g2 = cv.getContext('2d');
  box.querySelector('#bX').onclick = () => box.remove();

  // ---------- WebGL call counters ----------
  const C = { tex: 0, texB: 0, alloc: 0, mip: 0, buf: 0, bufB: 0, link: 0 };
  const srcB = (s) => { if (!s || typeof s !== 'object') return 0; if (s.byteLength != null) return s.byteLength; const w = s.width || s.videoWidth || s.displayWidth || 0, h = s.height || s.videoHeight || s.displayHeight || 0; return w * h * 4; };
  const wrap = (name, f) => { const o = gl[name]; if (!o || o.__b) return; const w = function (...a) { f(a); return o.apply(gl, a); }; w.__b = true; gl[name] = w; };
  wrap('texImage2D', (a) => { C.tex++; C.texB += a.length >= 8 ? (a[3] * a[4] * 4 || srcB(a[8])) : srcB(a[5]); });
  wrap('texSubImage2D', (a) => { C.tex++; C.texB += a.length >= 9 ? (a[4] * a[5] * 4 || srcB(a[8])) : srcB(a[6]); });
  wrap('texImage3D', (a) => { C.tex++; C.texB += (a[3] * a[4] * a[5] * 4) || 0; });
  wrap('texSubImage3D', (a) => { C.tex++; C.texB += (a[5] * a[6] * a[7] * 4) || 0; });
  wrap('compressedTexImage2D', (a) => { C.tex++; C.texB += srcB(a[6]); });
  wrap('compressedTexSubImage2D', (a) => { C.tex++; C.texB += srcB(a[7]); });
  wrap('texStorage2D', () => { C.alloc++; });
  wrap('generateMipmap', () => { C.mip++; });
  wrap('bufferData', (a) => { C.buf++; C.bufB += typeof a[1] === 'number' ? a[1] : (a[4] ? a[4] * (a[1].BYTES_PER_ELEMENT || 1) : a[1]?.byteLength || 0); });
  wrap('bufferSubData', (a) => { C.buf++; C.bufB += a[4] ? a[4] * (a[2].BYTES_PER_ELEMENT || 1) : a[2]?.byteLength || 0; });
  wrap('linkProgram', () => { C.link++; });

  // ---------- layer counters (wrapping instance methods; the layers' files are untouched) ----------
  const K = { fsel: 0, fbuild: 0, ffar: 0, mgen: 0, masm: 0, lsel: 0 };
  const L = () => ({ forest: window.forest, meadow: window.__MEADOW__, labels: window.labels, buildings: window.buildings, roads: window.roads });
  const hookM = (obj, name, f) => { if (!obj || typeof obj[name] !== 'function' || obj[name].__b) return; const o = obj[name]; const w = function (...a) { return f(o, this, a); }; w.__b = true; obj[name] = w; };
  function hookLayers() {
    const { forest, meadow, labels } = L();
    hookM(forest, 'selectTrees', (o, t, a) => { const s = t.lastSel ? `${t.lastSel.x},${t.lastSel.z},${t.lastSel.n},${t.lastSel.tv}` : ''; const r = o.apply(t, a); if (t.lastSel && s !== `${t.lastSel.x},${t.lastSel.z},${t.lastSel.n},${t.lastSel.tv}`) K.fsel++; return r; });
    hookM(forest, 'build', (o, t, a) => { K.fbuild++; return o.apply(t, a); });
    hookM(forest, 'buildFar', (o, t, a) => { K.ffar++; return o.apply(t, a); });
    hookM(meadow, 'gen', (o, t, a) => { K.mgen++; return o.apply(t, a); });
    hookM(labels, 'select', (o, t, a) => { K.lsel++; return o.apply(t, a); });
  }

  // ---------- long tasks, GPU timer ----------
  const longs = [];
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) longs.push([e.startTime, e.duration]); }).observe({ type: 'longtask' }); } catch (e) { /* not supported */ }
  const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2'); const qPend = [];
  let qCur = null;

  // ---------- GPU breakdown (phase 'gprof', standing still): one TIME_ELAPSED query per run of consecutive draws of the
  // same layer (three draws opaque front to back, so layers interleave; a query switches only when the layer changes).
  // Hooks Object3D.prototype.onBeforeRender / onAfterRender (no layer sets its own) only while the phase runs. Segments
  // cover the whole frame: 'frame: ...' = everything outside render passes (uploads, warm-up draws), 'main: clear' = the
  // clear and the sky-less setup, 'X: <layer>' = draws of that layer in pass X (main / refl = lake mirror), stage passes
  // (heightmap, light bake, object shadow) by their scene. The MSAA resolve happens at compositing, outside every query.
  const gpB = () => ({ acc: new Map(), draws: new Map(), tris: new Map(), frames: 0, fsum: [], drawFrames: 0 });
  const GP = { on: false, cur: null, list: [], pend: [], pool: [], pass: '', cls: new Map(), disj: 0, B: { 1: gpB() }, bk: null };
  GP.bk = GP.B[1];
  const mainScene = stage.scene;
  const gpMark = (label) => {
    if (GP.cur && GP.cur.label === label) return;
    if (GP.cur) { gl.endQuery(tq.TIME_ELAPSED_EXT); GP.list.push(GP.cur); GP.cur = null; }
    if (label) { const q = GP.pool.pop() || gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); GP.cur = { q, label }; }
  };
  const box3 = new THREE.Box3();
  function layerOf(o) {
    let l = GP.cls.get(o); if (l) return l;
    const F = window.forest, B = window.buildings, R = window.roads, n = o.userData?.node;
    if (n && n.box) {
      const d = box3.copy(n.box).distanceToPoint(camera.position);
      l = d < 1500 ? 'terrain < 1.5 km' : d < 6000 ? 'terrain 1.5-6 km' : 'terrain > 6 km';
    } else if ((o.name === 'sky' || o.renderOrder === -1) && o.parent === mainScene) l = 'sky';
    else for (let p = o; p && !l; p = p.parent) {
      if (F && p === F.shellGroup) l = 'forest shell (far canopy)';
      else if (F && p === F.farGroup) l = 'forest impostors';
      else if (F && p === F.group) l = 'forest near trees';
      else if (p.name === 'meadowlife') l = 'meadow ' + (o.name || '').replace(/^meadow_|_blk$/g, '');
      else if (B && p === B.group) l = 'buildings';
      else if (R && p === R.group) l = 'roads';
      else if (p.name === 'streetFurniture') l = 'street furniture';
      else if (p.name === 'fields') l = 'fields';
    }
    l = l || 'other ' + (o.name || o.type);
    GP.cls.set(o, l); return l;
  }
  const O3 = THREE.Object3D.prototype, obr0 = O3.onBeforeRender, oar0 = O3.onAfterRender;
  function gpHook(on) {
    if (!tq) return;
    GP.on = on;
    if (!on) { O3.onBeforeRender = obr0; O3.onAfterRender = oar0; gpMark(null); return; }
    O3.onBeforeRender = function (r, sc, cam, geo) {
      if (this.isScene) {
        const rt = r.getRenderTarget();
        GP.pass = this === mainScene ? (rt === null || rt === pf.srt ? 'main' : rt === pf.reflRT ? 'refl' : 'main->rt') : '';   // pf.srt: the render-scale target
        gpMark(GP.pass ? `${GP.pass}: clear` : this === stage.hmScene ? 'stage: heightmap' : this === stage.lightScene ? 'stage: light bake' : this === stage.objScene ? 'stage: object shadow' : 'other pass');
        return;
      }
      if (this.name === 'upscale') { gpMark('upscale + sharpen (render scale)'); return; }
      if (GP.pass === 'main') gpMark(layerOf(this));
      else if (GP.pass) gpMark(`${GP.pass}: ${layerOf(this)}`);
      const k = GP.pass ? (GP.pass === 'main' ? layerOf(this) : `${GP.pass}: ${layerOf(this)}`) : null;
      if (k) { GP.bk.draws.set(k, (GP.bk.draws.get(k) || 0) + 1);
        if (geo && this.isMesh) { const n = Math.min(geo.drawRange.count, geo.index ? geo.index.count : geo.attributes.position?.count || 0) / 3, inst = this.isInstancedMesh ? this.count : geo.isInstancedBufferGeometry ? Math.min(geo.instanceCount, Infinity) : 1; GP.bk.tris.set(k, (GP.bk.tris.get(k) || 0) + n * inst); } }
    };
    O3.onAfterRender = function () { if (this.isScene) { GP.pass = ''; gpMark('frame: outside passes (uploads, warm-up)'); } };
  }
  function gpPoll() {
    for (let i = 0; i < GP.pend.length;) {
      const f = GP.pend[i], last = f[f.length - 1];
      if (last && !gl.getQueryParameter(last.q, gl.QUERY_RESULT_AVAILABLE)) { i++; continue; }
      if (gl.getParameter(tq.GPU_DISJOINT_EXT)) GP.disj++;
      else if (f.length) {
        let s = 0;
        const bk = f.bk;
        for (const e of f) { const ms = gl.getQueryParameter(e.q, gl.QUERY_RESULT) / 1e6; s += ms; bk.acc.set(e.label, (bk.acc.get(e.label) || 0) + ms); }
        bk.frames++; bk.fsum.push(s);
      }
      for (const e of f) GP.pool.push(e.q);
      GP.pend.splice(i, 1);
    }
  }
  function gpTable() {
    const b1 = GP.B[1]; if (!b1.frames) return ['GPU breakdown: no data (timer query not available)'];
    const sk = Object.keys(GP.B).find((k) => k !== '1'), bs = sk && GP.B[sk].frames ? GP.B[sk] : null, s2 = sk ? +sk : 0;
    const mean = (b, k) => (b.acc.get(k) || 0) / b.frames;
    const rows = [...new Set([...b1.acc.keys(), ...(bs ? bs.acc.keys() : [])])].map((k) => [k, mean(b1, k)]).sort((a, b) => b[1] - a[1] || (bs ? mean(bs, b[0]) - mean(bs, a[0]) : 0));
    const tot = rows.reduce((s, r) => s + r[1], 0), totS = bs ? [...bs.acc.keys()].reduce((s, k) => s + mean(bs, k), 0) : 0;
    const dpf = (k) => (b1.draws.get(k) || 0) / Math.max(1, b1.drawFrames || b1.frames), tpf = (k) => (b1.tris.get(k) || 0) / Math.max(1, b1.drawFrames || b1.frames) / 1000;
    // pixel-bound share f from t(s) = t1 (1 - f + f s^2), s = render scale of the second bucket
    const pf_ = (t1, ts) => (t1 > 0 ? Math.max(0, Math.min(1, (t1 - ts) / (t1 * (1 - s2 * s2)))) : 0);
    return [`GPU breakdown (gprof: ${b1.frames} frames, mean ms per frame; sum ${tot.toFixed(1)} ms, median frame ${q(b1.fsum, 0.5).toFixed(1)} ms${GP.disj ? `, ${GP.disj} disjoint dropped` : ''})` + (bs ? `; at render scale ${s2}: ${bs.frames} frames, sum ${totS.toFixed(1)} ms (interleaved 1 / ${s2} / 1 / ${s2})` : ''),
      '  layer                                   ms      %  draws  ktris' + (bs ? `  ms@${s2}  pixel-bound` : ''),
      ...rows.filter((r) => r[1] >= 0.02 || (bs && mean(bs, r[0]) >= 0.02)).map(([k, v]) => `  ${k.padEnd(38)}${v.toFixed(2).padStart(6)} ${(v / tot * 100).toFixed(1).padStart(6)} ${dpf(k).toFixed(0).padStart(6)}${tpf(k).toFixed(0).padStart(7)}` + (bs ? `${mean(bs, k).toFixed(2).padStart(8)} ${(pf_(v, mean(bs, k)) * 100).toFixed(0).padStart(8)} %` : '')),
      ...(bs ? [`  ${'total'.padEnd(38)}${tot.toFixed(2).padStart(6)} ${''.padStart(20)}${totS.toFixed(2).padStart(8)} ${(pf_(tot, totS) * 100).toFixed(0).padStart(8)} %`] : [])];
  }


  // ---------- per-frame record ----------
  let phase = null, recs = [], snap = null, lastT = 0, lastHeap = 0, frameNo = 0;
  const snapshot = () => {
    const ly = L();
    return { req: terrain.stats.req, built: terrain.stats.loaded, progs: renderer.info.programs?.length || 0, ...C, ...K,
      masm: ly.meadow?.lastAsm || 0, bver: ly.buildings?.version || 0, rt: ly.roads?.stats?.tiles || 0, warm: pf.warm?.n || 0,
      sj: window.sched?.total.jobs || 0, sg: window.sched?.total.gates || 0 };
  };
  pf.onBegin = () => {
    if (!phase || !tq) return;
    if (GP.on) { GP.cls.clear(); GP.list = []; GP.list.bk = GP.bk; gpMark('frame: outside passes (uploads, warm-up)'); GP.bk.drawFrames++; return; }
    if (qCur) return;
    qCur = { q: gl.createQuery(), i: frameNo }; gl.beginQuery(tq.TIME_ELAPSED_EXT, qCur.q);
  };
  pf.onFrame = (now) => {
    frameNo++;
    if (GP.on) { gpMark(null); if (GP.list.length) GP.pend.push(GP.list); GP.list = []; GP.list.bk = GP.bk; }
    if (tq && GP.pend.length) gpPoll();
    if (qCur) { gl.endQuery(tq.TIME_ELAPSED_EXT); qPend.push(qCur); qCur = null; }
    for (let i = 0; i < qPend.length;) {
      const p = qPend[i];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) { i++; continue; }
      const disj = gl.getParameter(tq.GPU_DISJOINT_EXT);
      let r = null; for (let j = recs.length - 1; j >= 0 && j >= recs.length - 40; j--) if (recs[j].i === p.i) { r = recs[j]; break; } if (r && !disj) r.gpu = gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(p.q); qPend.splice(i, 1);
    }
    if (!phase) { lastT = now; return; }
    const s = snapshot(), d = {};
    for (const k in s) d[k] = s[k] - snap[k];
    snap = s;
    const heap = performance.memory?.usedJSHeapSize || 0, gc = lastHeap && heap < lastHeap - 1e6 ? 1 : 0; lastHeap = heap;
    const S = window.sched;
    const r = { i: frameNo - 1, ph: phase.name, t: now, dt: lastT ? now - lastT : 0, cpu: pf.cpuMs, gpu: null, lt: { ...lt }, tags: [...(stage.tags || [])],
      req: d.req, built: d.built, tex: d.tex, texB: d.texB, mip: d.mip, buf: d.buf, bufB: d.bufB, link: Math.max(d.link, d.progs), bake: stage.tags?.length ? 1 : 0,
      fsel: d.fsel, fbuild: d.fbuild + d.ffar, mgen: d.mgen, masm: d.masm ? 1 : 0, lsel: d.lsel, lq: L().labels?.stats?.queries || 0,
      bld: d.bver, roads: d.rt, warm: d.warm, sj: d.sj, sg: d.sg, gc, keep: phase.keep ? phase.keep(now) : true };
    lastT = now;
    if (r.dt > 0) recs.push(r), drawBar(r);
  };

  // ---------- graph ----------
  let gx = 0, g0 = 0; const GT = 39000;   // the scripted phases take ~37 s
  function drawGrid() {
    g2.fillStyle = '#111'; g2.fillRect(0, 0, cv.width, cv.height);
    g2.font = '10px monospace';
    for (const [ms, c] of [[16.7, '#2c5'], [33.3, '#ca3'], [50, '#c44']]) { const y = cv.height - ms * 2; g2.fillStyle = c; g2.fillRect(0, y, cv.width, 1); g2.fillText(`${ms.toFixed(0)} ms`, 2, y - 2); }
    let x = 60; for (const [n, c] of PH) { g2.fillStyle = c; g2.fillRect(x, 4, 8, 8); g2.fillStyle = '#ccc'; g2.fillText(n, x + 11, 12); x += 70; }
    gx = 0; g0 = 0;
  }
  function drawBar(r) {
    if (!g0) g0 = r.t - r.dt;
    const x1 = Math.min(cv.width, (r.t - g0) / GT * cv.width), x0 = Math.max(gx, x1 - Math.max(1, r.dt / GT * cv.width)); gx = x1;
    const h = Math.min(cv.height, r.dt * 2), y = cv.height - h;
    g2.fillStyle = r.keep ? COL[r.ph] : '#444'; g2.fillRect(x0, y, Math.max(1, x1 - x0 - 0.3), h);
    g2.fillStyle = '#fff'; g2.fillRect(x0, cv.height - Math.min(cv.height, r.cpu * 2), Math.max(1, x1 - x0), 1);   // white = CPU ms
    for (const [ms, c] of [[16.7, '#2c5'], [33.3, '#ca3'], [50, '#c44']]) { g2.fillStyle = c; g2.fillRect(x0, cv.height - ms * 2, Math.max(1, x1 - x0), 1); }
  }

  // ---------- GPU memory estimate (bytes three has uploaded): terrain tile textures and buffers by drawn / out-of-view cut
  // (hmCover, pre-uploaded by perf.js scanWarm) / other loaded tiles, plus every other texture and geometry in the scene ----------
  function gpuMem() {
    const P = renderer.properties, drawn = new Set(terrain.drawn), cover = new Set(terrain.hmCover), seenT = new Set(), seenG = new Set();
    const tb = (t) => { const i = t.image; if (!i) return 0; const w = i.width || 0, h = i.height || 0, d = i.depth || 1; const bpp = t.type === THREE.HalfFloatType ? 8 : t.type === THREE.FloatType ? 16 : 4; return w * h * d * bpp * (t.generateMipmaps || (t.minFilter >= THREE.NearestMipmapNearestFilter && t.minFilter <= THREE.LinearMipmapLinearFilter && t.mipmaps?.length) ? 1.333 : 1); };
    const gb = (g) => { let s = 0; for (const k in g.attributes) { const a = g.attributes[k]; s += (a.isInterleavedBufferAttribute ? a.data.array : a.array)?.byteLength || 0; } if (g.index) s += g.index.array.byteLength; return s; };
    const up = (t) => !!P.get(t).__webglTexture;
    const R = { tDrawn: 0, tCover: 0, tOther: 0, tNotUp: 0, gDrawn: 0, gCover: 0, gOther: 0, nDrawn: drawn.size, nCover: cover.size, nOther: 0, rest: 0, restG: 0, rt: 0 };
    for (const m of terrain.group.children) {
      const k = drawn.has(m) ? 'Drawn' : cover.has(m) ? 'Cover' : 'Other'; if (k === 'Other') R.nOther++;
      const u = m.material.uniforms; let any = false;
      for (const n of ['map', 'mask', 'lc', 'relief']) { const t = u[n]?.value; if (!t?.isTexture || seenT.has(t)) continue; seenT.add(t); if (up(t)) { R['t' + k] += tb(t); any = true; } else R.tNotUp += tb(t); }
      if (!seenG.has(m.geometry)) { seenG.add(m.geometry); if (any || k === 'Drawn') R['g' + k] += gb(m.geometry); }
    }
    stage.scene.traverse((o) => {
      if (o.geometry && !seenG.has(o.geometry)) { seenG.add(o.geometry); R.restG += gb(o.geometry); }
      for (const mm of [].concat(o.material || [])) { const vals = []; if (mm.uniforms) for (const k in mm.uniforms) vals.push(mm.uniforms[k].value); for (const k of ['map', 'alphaMap', 'normalMap']) vals.push(mm[k]); for (const t of vals) if (t?.isTexture && !seenT.has(t)) { seenT.add(t); if (up(t)) { if (t.isRenderTargetTexture) R.rt += tb(t); else R.rest += tb(t); } } }
    });
    const MB = (b) => (b / 1048576).toFixed(0);
    return { ...R, txt: `GPU memory (est., uploaded): terrain tex drawn ${MB(R.tDrawn)} MB (${R.nDrawn} tiles) + out-of-view cut ${MB(R.tCover)} MB (${R.nCover}) + other loaded ${MB(R.tOther)} MB (${R.nOther}), not uploaded ${MB(R.tNotUp)} MB; terrain geometry ${MB(R.gDrawn + R.gCover + R.gOther)} MB; other textures ${MB(R.rest)} MB, render targets ${MB(R.rt)} MB, other geometry ${MB(R.restG)} MB` };
  }
  window.gpuMem = gpuMem;

  // ---------- live A/B variants (B = on) ----------
  function abVariant(v) {
    const vis = (get) => { let o = null, prev = true; return { on() { o = get(); if (o) { prev = o.visible; o.visible = false; } }, off() { if (o) o.visible = prev; } }; };
    const sc = /^scale(\d+)$/.exec(v);
    if (sc) { const pr0 = renderer.getPixelRatio(); return { on() { renderer.setPixelRatio(pr0 * +sc[1] / 100); renderer.setSize(innerWidth, innerHeight); }, off() { if (renderer.getPixelRatio() !== pr0) { renderer.setPixelRatio(pr0); renderer.setSize(innerWidth, innerHeight); } } }; }
    if (v === 'none') return { on() {}, off() {} };   // noise floor of the A/B itself
    // 'shold': the perf agent's branch-friendly fetches (forest impostor textureGrad, buildings textureLod) reverted live
    // 'impgrad': impostors with proper mips instead of LOD 0 (a look change, measured for the forest owner)
    if (v === 'shold' || v === 'impgrad') {
      const R = v === 'impgrad' ? [['  for (int i = 0; i < 4; i++) {\n    float w = vWt[i];', '  vec2 GX = dFdx(uv) * vec2(1.0 / 32.0, 1.0 / 16.0), GY = dFdy(uv) * vec2(1.0 / 32.0, 1.0 / 16.0);\n  for (int i = 0; i < 4; i++) {\n    float w = vWt[i];'], ['textureLod(uImpA, t, 0.0)', 'textureGrad(uImpA, t, GX, GY)'], ['textureLod(uImpN, t, 0.0)', 'textureGrad(uImpN, t, GX, GY)']] : [['textureLod(uImpA, t, 0.0)', 'texture2D(uImpA, t)'], ['textureLod(uImpN, t, 0.0)', 'texture2D(uImpN, t)'],
        ['float lc = textureLod(uLightC, c, 0.0).r;', 'float lc = texture2D(uLightC, c).r;'], ['mix(lc, textureLod(uLightF, f, 0.0).r, wf)', 'mix(lc, texture2D(uLightF, f).r, wf)'], ['textureGrad(uAtlas, uv, gx, gy)', 'texture2D(uAtlas, uv)']];
      const mats = () => { const a = new Set(); for (const g of [window.forest?.group, window.buildings?.group]) g?.traverse((o) => { if (o.material?.fragmentShader) a.add(o.material); }); return [...a]; };
      // applied and undone by text on every forest / buildings material present at that moment (far tiles built while the
      // variant is on clone a modified template, so a saved-copy restore would miss them)
      const apply = (fwd) => { for (const m of mats()) { let f = m.fragmentShader; for (const [x, y] of R) { const a = fwd ? x : y, b = fwd ? y : x; if (f.includes(a) && !(fwd && f.includes(b) && b.includes(a))) f = f.split(a).join(b); } if (f !== m.fragmentShader) { m.fragmentShader = f; m.needsUpdate = true; } } };
      return { on() { apply(true); }, off() { apply(false); } };
    }
    // the perf agent's lossless pass changes of 2026-12-17 undone live: sky first + mirror pass not gated by the lake query
    if (v === 'oldpass' || v === 'lakeq0') { const sky = stage.scene.children.find((o) => o.name === 'sky'), r0 = sky?.renderOrder, L = window.__lakeQ, l0 = L?.on;
      return { on() { if (sky && v === 'oldpass') sky.renderOrder = -1; if (L) L.on = false; }, off() { if (sky) sky.renderOrder = r0; if (L) L.on = l0; } }; }
    // draw order: an occluder drawn before the expensive terrain shader lets early-z reject the terrain pixels under it
    const ro = (get, val) => { let saved = []; return { on() { saved = get().map((o) => [o, o.renderOrder]); for (const [o] of saved) o.renderOrder = val; }, off() { for (const [o, r] of saved) o.renderOrder = r; saved = []; } }; };
    if (v === 'shellfirst') return ro(() => window.forest?.shellGroup ? [...window.forest.shellGroup.children] : [], -0.5);
    if (v === 'terrainlast') return ro(() => [...terrain.group.children], 0.5);
    if (v === 'forestfirst') return ro(() => { const a = []; window.forest?.group.traverse((o) => { if (o.isMesh) a.push(o); }); return a; }, -0.5);
    if (v === 'skylast' || v === 'skyfirst') { const sky = stage.scene.children.find((o) => o.name === 'sky' || o.renderOrder === -1 || o.renderOrder === 1e6); const r0 = sky.renderOrder; return { on() { sky.renderOrder = v === 'skylast' ? 1e6 : -1; }, off() { sky.renderOrder = r0; } }; }
    if (v === 'rs85nd') { const s0 = pf.scale; return { on() { pf.scale = 0.85; pf.depthResolve = false; }, off() { pf.scale = s0; pf.depthResolve = true; } }; }   // without the MSAA depth resolve
    const rsv = /^rs(\d+)$/.exec(v);   // the render-scale path (perf.js renderMain: offscreen target + sharpen), not the canvas size
    if (rsv) { const s0 = pf.scale; return { on() { pf.scale = +rsv[1] / 100; }, off() { pf.scale = s0; } }; }
    if (v === 'refl0') { const c = document.getElementById('chkRefl'); let p = true; return { on() { p = c.checked; c.checked = false; }, off() { c.checked = p; } }; }
    if (v === 'meadow0') return vis(() => stage.scene.getObjectByName('meadowlife'));
    if (v === 'forest0') return vis(() => window.forest?.group);
    if (v === 'fshell0') return vis(() => window.forest?.shellGroup);
    if (v === 'fimp0') return vis(() => window.forest?.farGroup);
    if (v === 'bldg0') return vis(() => window.buildings?.group);
    if (v === 'roads0') return vis(() => window.roads?.group);
    if (v === 'fields0') return vis(() => stage.scene.getObjectByName('fields'));
    if (v === 'sky0') return vis(() => stage.scene.children.find((o) => o.name === 'sky' || o.renderOrder === -1));
    // external variants: window.__ab[v] = { on, off } (set by a test driver)
    return window.__ab?.[v] || null;
  }
  function abLines() {
    const names = [...new Set(recs.filter((r) => r.ph.includes('|')).map((r) => r.ph.split('|')[0]))];
    return names.map((v) => {
      // trimmed mean (10 % off each end): the lake mirror renders every 2nd frame, so frame costs are bimodal
      const g = (s) => recs.filter((r) => r.ph === `${v}|${s}` && r.keep), med = (a, k) => { const x = a.map((r) => r[k]).filter((y) => y != null).sort((m, n) => m - n), c = Math.floor(x.length * 0.1), y = x.slice(c, x.length - c); return y.length ? y.reduce((s, z) => s + z, 0) / y.length : NaN; };
      const A = g('A'), B = g('B'), ga = med(A, 'gpu'), gb = med(B, 'gpu'), da = med(A, 'dt'), db = med(B, 'dt');
      return `  ${v.padEnd(10)} gpu A ${f1(ga)}  B ${f1(gb)}  (${gb - ga >= 0 ? '+' : ''}${(gb - ga).toFixed(2)} ms, ${((gb / ga - 1) * 100).toFixed(0)} %)   frame A ${f1(da)}  B ${f1(db)}   n ${A.length}/${B.length}`;
    });
  }

  // ---------- phases ----------
  const raf = () => new Promise((res) => requestAnimationFrame(res));
  let ptStart = 0; const phaseT0 = () => ptStart;
  async function runPhase(name, ms, step, keep) {
    phase = { name, keep }; snap = snapshot();
    const t0 = performance.now(); ptStart = t0;
    st.textContent = `${name}…`;
    for (;;) { const now = performance.now(); const k = Math.min(1, (now - t0) / ms); step(k, now - t0); if (k >= 1) break; await raf(); }
    await raf(); phase = null;
  }
  const q = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
  const sum = (a, k) => a.reduce((s, r) => s + (r[k] || 0), 0);
  function stats(name) {
    const a = recs.filter((r) => r.ph === name && r.keep), dts = a.map((r) => r.dt), cpu = a.map((r) => r.cpu), gpu = a.map((r) => r.gpu).filter((v) => v != null);
    const lay = {}; for (const r of a) for (const k in r.lt) lay[k] = (lay[k] || 0) + r.lt[k] / a.length;
    return { name, frames: a.length, med: q(dts, 0.5), p95: q(dts, 0.95), worst: Math.max(...dts), over33: dts.filter((v) => v > 33.4).length,
      cpu: q(cpu, 0.5), cpu95: q(cpu, 0.95), gpu: gpu.length ? q(gpu, 0.5) : null, gpu95: gpu.length ? q(gpu, 0.95) : null,
      req: sum(a, 'req'), built: sum(a, 'built'), tex: sum(a, 'tex'), texMB: sum(a, 'texB') / 1e6, mip: sum(a, 'mip'), buf: sum(a, 'buf'), bufMB: sum(a, 'bufB') / 1e6,
      link: sum(a, 'link'), bake: sum(a, 'bake'), fsel: sum(a, 'fsel'), fbuild: sum(a, 'fbuild'), mgen: sum(a, 'mgen'), masm: sum(a, 'masm'), lsel: sum(a, 'lsel'), lq: sum(a, 'lq'),
      bld: sum(a, 'bld'), warm: sum(a, 'warm'), sj: sum(a, 'sj'), sg: sum(a, 'sg'), gc: sum(a, 'gc'),
      long: a.length ? longs.filter(([t]) => t >= a[0].t - a[0].dt && t <= a[a.length - 1].t).length : 0, lay };
  }
  const f1 = (v) => (v == null || Number.isNaN(v) ? '  -  ' : v.toFixed(1).padStart(5));
  function report(meta) {
    const S = [...PH.map(([n]) => n), 'gprof'].map((n) => stats(n)).filter((s) => s.frames), by = Object.fromEntries(S.map((s) => [s.name, s]));
    if (by.gprof && GP.B[1].fsum.length) by.gprof.gpu = q(GP.B[1].fsum, 0.5);
    const head = 'phase   frm   med   p95 worst >33 |  cpu cpu95   gpu | req bld  tex  texMB  buf  bufMB link bake | fsel fbld mgen masm lsel  lq warm sjob gate long gc';
    const rows = S.map((s) => `${s.name.padEnd(7)}${String(s.frames).padStart(4)} ${f1(s.med)} ${f1(s.p95)} ${f1(s.worst)} ${String(s.over33).padStart(3)} | ${f1(s.cpu)} ${f1(s.cpu95)} ${f1(s.gpu)} | ${String(s.req).padStart(3)} ${String(s.built).padStart(3)} ${String(s.tex).padStart(4)} ${s.texMB.toFixed(1).padStart(6)} ${String(s.buf).padStart(4)} ${s.bufMB.toFixed(1).padStart(6)} ${String(s.link).padStart(4)} ${String(s.bake).padStart(4)} | ${[s.fsel, s.fbuild, s.mgen, s.masm, s.lsel, s.lq, s.warm, s.sj, s.sg, s.long, s.gc].map((v) => String(v).padStart(4)).join(' ')}`);
    const lk = [...new Set(S.flatMap((s) => Object.keys(s.lay)))];
    const lay = ['layer ms (mean/frame) ' + lk.map((k) => k.padStart(7)).join(''), ...S.map((s) => `  ${s.name.padEnd(20)}` + lk.map((k) => (s.lay[k] ?? 0).toFixed(2).padStart(7)).join(''))];
    const t2 = by.turn2, s0 = by.still, s8 = by.still8;
    const rel = (a, b) => (a / b - 1) * 100;
    const full = !!(t2 && s0 && s8);
    const accA = full ? rel(t2.med, s0.med) : 0, accB = full ? rel(t2.med, s8.med) : 0;
    const okA = !full || accB <= 10, z = full ? { 'tile requests': t2.req, 'texture uploads': t2.tex, 'buffer uploads': t2.buf, 'program links': t2.link, 'bake frames': t2.bake } : {};
    const okB = Object.values(z).every((v) => v === 0);
    const acc = !full ? ['(partial run: no turn acceptance)'] : [
      `${okA ? 'PASS' : 'FAIL'}  turn2 median ${t2.med.toFixed(1)} ms vs standing at the same 8 headings (still8) ${s8.med.toFixed(1)} ms (${accB >= 0 ? '+' : ''}${accB.toFixed(0)} %, limit +10 %); vs still at the start heading ${s0.med.toFixed(1)} ms (${accA >= 0 ? '+' : ''}${accA.toFixed(0)} %); cpu ${t2.cpu.toFixed(1)} vs ${s8.cpu.toFixed(1)} / ${s0.cpu.toFixed(1)} ms`,
      `${okB ? 'PASS' : 'FAIL'}  turn2 work: ` + Object.entries(z).map(([k, v]) => `${k} ${v}`).join(', '),
    ];
    const worst = recs.filter((r) => r.keep).sort((a, b) => b.dt - a.dt).slice(0, 10).map((r) => {
      const what = [];
      for (const k of ['req', 'built', 'tex', 'buf', 'link', 'fsel', 'fbuild', 'mgen', 'masm', 'lsel', 'warm', 'sj', 'sg', 'gc']) if (r[k]) what.push(`${k} ${r[k]}`);
      if (r.texB > 1e5) what.push(`${(r.texB / 1e6).toFixed(1)} MB tex`); if (r.bufB > 1e5) what.push(`${(r.bufB / 1e6).toFixed(1)} MB buf`);
      const ly = Object.entries(r.lt).filter(([, v]) => v > 1.5).map(([k, v]) => `${k} ${v}`).join(' ');
      return `  ${r.ph.padEnd(6)} ${r.dt.toFixed(0).padStart(4)} ms  cpu ${r.cpu.toFixed(1)}${r.gpu != null ? ` gpu ${r.gpu.toFixed(1)}` : ''}  [${ly}] ${what.join(', ')}${r.tags.length ? `  stage: ${r.tags.join(' ')}` : ''}`;
    });
    const gpt = GP.B[1].frames ? ['', ...gpTable()] : [], ab = abLines(), abt = ab.length ? ['', 'live A/B while standing (B = variant on; gpu = trimmed-mean GPU ms/frame, ABBA x2):', ...ab] : [];
    const txt = [`bench2 ${new Date().toISOString().slice(0, 16)} ${location.pathname.split('/').pop()}${location.search}`, meta, '', head, ...rows, '', ...acc, ...gpt, ...abt, '', ...lay, '', 'worst frames (layer ms > 1.5, what ran):', ...worst,
      '', 'columns: med/p95/worst = rAF interval ms; cpu = main-thread ms in the frame; gpu = GPU ms (timer query, if the browser exposes it); tex/buf = WebGL upload calls; link = programs linked;',
      'bake = frames with light / heightmap / object-shadow work; fsel = forest re-selections; fbld = forest tile builds; mgen = meadow cells; masm = meadow assemblies; lsel/lq = label selections / occlusion queries;',
      'warm = meshes pre-uploaded by perf.js; sjob/gate = scheduler jobs / gated tile builds; long = long tasks (> 50 ms); gc = heap drops > 1 MB (approx)'].join('\n');
    return { txt, ok: okA && okB, okA, okB, stats: S };
  }

  async function run() {
    box.querySelector('#bCopy').disabled = box.querySelector('#bAgain').disabled = true;
    out.textContent = 'hands off mouse and keyboard until it says done (about 40 s after loading)'; st.textContent = 'waiting for tiles…';
    // loaded = tiles and layers settled, the first light bake done, the pre-warm done, no queued work; 3 checks in a row
    const tw = performance.now(); let ok = 0;
    const ready = () => { const S = window.sched; return !!(window.settled && window.settled()) && !stage.job && (!pf.warmOn || pf.prewarmDone) && (!S || S.off || (!S.gates.length && !S.jobs.some((j) => !j.idle))); };
    while (ok < 3 && performance.now() - tw < 150000) { await new Promise((r) => setTimeout(r, 500)); ok = ready() ? ok + 1 : 0; st.textContent = `waiting for tiles… ${((performance.now() - tw) / 1000).toFixed(0)} s`; }
    st.textContent = 'settling…'; await new Promise((r) => setTimeout(r, 2000));
    const v0 = validity();
    hookLayers(); recs = []; drawGrid();
    pf.frozen = true;
    const wasFly = fly.on; setFly(true);
    const y0 = fly.yaw, p0 = camera.position.clone(), pitch0 = fly.pitch;
    const TURN = +(Q.get('turn') || 8000);
    // ?bphases=still,gprof,ab  runs only those phases (quick GPU runs); default: all but 'ab'
    const PHS = new Set((Q.get('bphases') || 'still,gprof,turn1,turn2,still8,fly').split(','));
    if (PHS.has('still')) await runPhase('still', 5000, () => {});
    if (PHS.has('gprof') && tq) {
      // ?gprofscale=0.5: the same breakdown at a lower render scale, interleaved 1 / s / 1 / s, splits pixel from vertex cost
      // ?gprofrs=0.85: the second bucket through the render-scale path (perf.js renderMain: offscreen target + upscale pass)
      const viaRS = Q.has('gprofrs'), gs = +(Q.get('gprofrs') || Q.get('gprofscale') || 0), pr0 = renderer.getPixelRatio(), T = +(Q.get('gprof') || 3000), rs0 = pf.scale;
      const setS = (s) => { if (viaRS) { pf.scale = s === 1 ? rs0 : s; return; } if (renderer.getPixelRatio() !== pr0 * s) { renderer.setPixelRatio(pr0 * s); renderer.setSize(innerWidth, innerHeight); } };
      if (gs) GP.B[gs] = gpB();
      for (const s of gs ? [1, gs, 1, gs] : [1]) {
        setS(s); for (let i = 0; i < 20; i++) await raf();   // settle (canvas realloc), outside the buckets
        GP.bk = GP.B[s]; gpHook(true); await runPhase('gprof', gs ? T / 2 : T, () => {}); gpHook(false);
      }
      setS(1); for (let i = 0; i < 8 && GP.pend.length; i++) { await raf(); gpPoll(); }
    }
    // ?bab=refl0,scale85,...  live A/B while standing (A = as is, B = variant), ABBA ABBA, 1.2 s each, 0.35 s settle discarded
    if (PHS.has('ab')) for (const v of (Q.get('bab') || 'refl0').split(',')) {
      const V = abVariant(v); if (!V) continue;
      for (const s of 'ABBAABBA') {
        if (s === 'B') V.on(); else V.off();
        await runPhase(`${v}|${s}`, 1200, () => {}, () => performance.now() - phaseT0() > 350);
      }
      V.off();
    }
    const vT = validity();   // steady frame at the start position (after the fly-through tiles are still swapping)
    let snapT = 0;
    if (PHS.has('turn1')) await runPhase('turn1', TURN, (k) => { fly.yaw = y0 + 2 * Math.PI * k; });
    if (PHS.has('turn2')) await runPhase('turn2', TURN, (k) => { fly.yaw = y0 + 2 * Math.PI * k; });
    if (PHS.has('still8')) await runPhase('still8', 6000, (k, el) => { const i = Math.min(7, Math.floor(el / 750)); const y = y0 + i * Math.PI / 4; if (fly.yaw !== y) { fly.yaw = y; snapT = el; } }, () => performance.now() - phaseT0() - snapT > 300);
    fly.yaw = y0;
    const d = new THREE.Vector3(-Math.sin(y0), 0, -Math.cos(y0));
    if (PHS.has('fly')) await runPhase('fly', 10000, (k) => { camera.position.copy(p0).addScaledVector(d, 1000 * k); });
    camera.position.copy(p0); fly.yaw = y0; fly.pitch = pitch0; if (!wasFly) setFly(false);
    pf.frozen = false;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuName = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const meta = `${gpuName} · canvas ${renderer.domElement.width}x${renderer.domElement.height} (pr ${renderer.getPixelRatio().toFixed(2)}, dpr ${devicePixelRatio}) · ${navigator.userAgent.match(/Chrome\/[\d.]+|Firefox\/[\d.]+|Version\/[\d.]+ Safari/)?.[0] || ''} · gpu timer ${tq ? 'yes' : 'no'} · programs ${renderer.info.programs?.length} · prewarm ${pf.prewarmMs != null ? pf.prewarmMs.toFixed(0) + ' ms' : 'off'} · sched ${window.sched?.off ? 'off' : 'on'} · tiles ${terrain.stats.tiles} · draws ${renderer.info.render.calls} · gpu objects ${renderer.info.memory.textures} textures / ${renderer.info.memory.geometries} geometries · scale ${pf.scale ?? 1}`;
    const v1 = validity(), why = [...new Set([...v0.why, ...vT.why, ...v1.why.filter((w) => !/^terrain covers/.test(w))])], valid = !why.length;
    let mem = ''; try { mem = '\n' + gpuMem().txt; } catch (e) { mem = '\nGPU memory: ' + e.message; }
    const R = report(meta + ` · terrain cover ${(v0.cov.frac * 100).toFixed(0)}/${(vT.cov.frac * 100).toFixed(0)} %` + mem);
    if (!valid) { R.txt = `INVALID RUN: numbers below are not usable\n${why.map((w) => '  ' + w).join('\n')}\n\n` + R.txt.replace(/^(PASS|FAIL) /gm, '---- '); R.ok = false; }
    window.benchValid = valid;
    out.innerHTML = '';
    const pre = document.createElement('span'); pre.textContent = R.txt; out.append(pre);
    if (!valid) { const b = document.createElement('b'); b.textContent = ' INVALID RUN (broken frame): ' + why[0] + ' '; b.style.cssText = 'display:block;margin:4px 0;padding:3px 8px;border-radius:4px;background:#b0201a;color:#fff;font-size:12px'; out.prepend(b); }
    else for (const [ok, l] of [[R.okA, 'turn cost'], [R.okB, 'turn work']]) { const b = document.createElement('b'); b.textContent = ` ${l}: ${ok ? 'PASS' : 'FAIL'} `; b.style.cssText = `display:inline-block;margin:4px 6px 0 0;padding:1px 6px;border-radius:4px;background:${ok ? '#1d6b35' : '#8a2a22'}`; out.prepend(b); }
    st.textContent = !valid ? 'done: INVALID (broken frame), copy the results into the chat' : R.ok ? 'done: PASS, copy the results into the chat' : 'done: see FAIL lines, copy the results into the chat';
    window.benchResult = R.txt; window.benchStats = R.stats; console.log(R.txt);
    box.querySelector('#bCopy').disabled = box.querySelector('#bAgain').disabled = false;
  }
  box.querySelector('#bCopy').onclick = async () => {
    const t = window.benchResult || '';
    try { await navigator.clipboard.writeText(t); st.textContent = 'copied: paste it into the chat'; }
    catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); st.textContent = 'copied (fallback): paste it into the chat'; }
  };
  box.querySelector('#bAgain').onclick = () => run();
  return run();
}
