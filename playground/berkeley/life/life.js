// LIFE: traffic, pedestrians, campus accessibility carts, shared scooters and the Hell Yeah guy on Telegraph.
// Loaded by app.js after the map is shown; update(dt, now) is called every frame. Graphs come precomputed from
// opus/gen (life.bin); ground heights are sampled once at start-up with the map's own sampler (time-sliced).
// Everything is typed arrays and a handful of InstancedMeshes; nothing is allocated per frame.
import { personGeometry, personMaterial, personLodGeometry, personHull, vehicleGeometries, vehicleMaterial, bubbleTexture, wheelGeometry, heroGeometry, heroTexture } from './meshes.js?v=10';
import { SEALS, SEAL_R, BALL, BALL_SLOTS } from '../landmarks/superstitions/data.js?v=3';   // the Memorial Glade seals and the 4.0 ball

const VER = 4;
// default population (the adaptive density scales the active share of walkers, wanderers and cars)
const N_WALK = 1400, N_WANDER = 320, N_STATIC = 130, N_USER = 44, N_CART = 7, N_CAR = 240, N_RSCOOT = 20, N_SCOOTER = 140;
// the player (player/): drivers who get out of a car the player takes, and extra car slots for cars the player parks
const N_EX = 8, N_XCAR = 8;
const HELL_YEAH = { x: -122.0, z: 357.0, yaw: 0.35 };   // on the brick apron of Sproul Plaza at Telegraph & Bancroft, facing the crossing

let THREE, o, scene, camera, group;
const rnd = (() => { let s = 1234567; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();

// ------------------------------------------------------------------ data
let PX, PZ, PY, PS, PF, NPTS;
let E_P0, E_NP, E_A, E_B, E_LEN, E_F, E_LO, E_RO, E_POP, nPE, nPN, ADJ_ST, ADJ, NODE_X, NODE_Z;
let S_P0, S_NP, S_LEN, S_NODE, S_CLS, S_F, S_V, S_PH, S_CLR, NXT_ST, NXT, CF_ST, CF, nSeg, nLane, SIG, NODE_OFF;
let XW_E, XW_S0, XW_S1, nXW, XW_SIGN, XW_PHASE, SEGX_ST, SEGX_K, SEGX_S, EDGX_ST, EDGX_K;
let AREAS = [], SPOTS = [], CSTOPS = [], BSTOPS_ST, BSTOPS_S, ENTRIES = [];
const F_STEPS = 1, F_CROSS = 2, F_CART = 4, F_SIDE = 8, F_GLADE = 16, F_SCOOT = 32, F_SERV = 64;
const SF_CONN = 1, SF_EXIT = 2, SF_STOP = 4, SF_SIG = 8, SF_UTURN = 16, SF_ENTRY = 32;

async function loadData() {
  const buf = await fetch(new URL(`./life.bin?v=${VER}`, import.meta.url)).then((r) => { if (!r.ok) throw new Error('life.bin ' + r.status); return r.arrayBuffer(); });
  const hl = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const base = 4 + hl, TA = { int16: Int16Array, uint8: Uint8Array, int32: Int32Array, float32: Float32Array };
  const A = (k) => { const [dt, off, n] = H.arrays[k]; return new TA[dt](buf, base + off, n); };
  NPTS = H.npts;
  const pxz = A('pxz'); PX = new Float32Array(NPTS); PZ = new Float32Array(NPTS); PY = new Float32Array(NPTS); PS = new Float32Array(NPTS);
  for (let i = 0; i < NPTS; i++) { PX[i] = pxz[2 * i] / H.scale; PZ[i] = pxz[2 * i + 1] / H.scale; }
  PF = A('pflag');
  // walk graph
  nPE = H.nPedE; nPN = H.nPedN;
  const pe = A('pedE'), pi = A('pedI');
  E_P0 = new Int32Array(nPE); E_NP = new Int32Array(nPE); E_A = new Int32Array(nPE); E_B = new Int32Array(nPE);
  E_LEN = new Float32Array(nPE); E_F = new Uint8Array(nPE); E_LO = new Float32Array(nPE); E_RO = new Float32Array(nPE); E_POP = new Float32Array(nPE);
  for (let e = 0; e < nPE; e++) {
    E_P0[e] = pe[4 * e]; E_NP[e] = pe[4 * e + 1]; E_A[e] = pe[4 * e + 2]; E_B[e] = pe[4 * e + 3];
    E_F[e] = pi[4 * e]; E_LO[e] = pi[4 * e + 1] / 10; E_RO[e] = pi[4 * e + 2] / 10; E_POP[e] = pi[4 * e + 3] / 10;
    arcs(E_P0[e], E_NP[e]); E_LEN[e] = PS[E_P0[e] + E_NP[e] - 1];
  }
  const cnt = new Int32Array(nPN + 1);
  for (let e = 0; e < nPE; e++) { cnt[E_A[e] + 1]++; cnt[E_B[e] + 1]++; }
  for (let i = 0; i < nPN; i++) cnt[i + 1] += cnt[i];
  ADJ_ST = cnt; ADJ = new Int32Array(2 * nPE); const fill = cnt.slice(0, nPN);
  NODE_X = new Float32Array(nPN); NODE_Z = new Float32Array(nPN);
  for (let e = 0; e < nPE; e++) {
    ADJ[fill[E_A[e]]++] = e * 2; ADJ[fill[E_B[e]]++] = e * 2 + 1;
    NODE_X[E_A[e]] = PX[E_P0[e]]; NODE_Z[E_A[e]] = PZ[E_P0[e]];
    NODE_X[E_B[e]] = PX[E_P0[e] + E_NP[e] - 1]; NODE_Z[E_B[e]] = PZ[E_P0[e] + E_NP[e] - 1];
  }
  // lanes + connectors
  nSeg = H.nSeg; nLane = H.nLane;
  const vs = A('vehS'), vi = A('vehI');
  S_P0 = new Int32Array(nSeg); S_NP = new Int32Array(nSeg); S_LEN = new Float32Array(nSeg); S_NODE = new Int32Array(nSeg);
  S_CLS = new Uint8Array(nSeg); S_F = new Uint8Array(nSeg); S_V = new Float32Array(nSeg); S_PH = new Uint8Array(nSeg); S_CLR = new Float32Array(nSeg);
  for (let s = 0; s < nSeg; s++) {
    S_P0[s] = vs[4 * s]; S_NP[s] = vs[4 * s + 1]; S_NODE[s] = vs[4 * s + 2]; S_CLS[s] = vs[4 * s + 3];
    S_F[s] = vi[4 * s]; S_V[s] = vi[4 * s + 1] / 8; S_PH[s] = vi[4 * s + 2]; S_CLR[s] = vi[4 * s + 3] / 10;
    arcs(S_P0[s], S_NP[s]); S_LEN[s] = PS[S_P0[s] + S_NP[s] - 1];
    if (s < nLane && (S_F[s] & SF_ENTRY)) ENTRIES.push(s);
  }
  NXT_ST = A('nxtSt'); NXT = A('nxt'); CF_ST = A('cfSt'); CF = A('cf'); SIG = A('sig');
  NODE_OFF = new Float32Array(SIG.length); for (let i = 0; i < SIG.length; i++) NODE_OFF[i] = rnd() * 40;
  // crosswalks
  nXW = H.nXW;
  const xw = A('xw'), xwSt = A('xwSt'), xwSeg = A('xwSeg'), xwSv = A('xwSv');
  XW_E = new Int32Array(nXW); XW_S0 = new Float32Array(nXW); XW_S1 = new Float32Array(nXW);
  XW_SIGN = new Int32Array(nXW).fill(-1); XW_PHASE = new Uint8Array(nXW);
  for (let k = 0; k < nXW; k++) { XW_E[k] = xw[3 * k]; XW_S0[k] = xw[3 * k + 1]; XW_S1[k] = xw[3 * k + 2]; }
  const segLists = Array.from({ length: nSeg }, () => []);
  for (let k = 0; k < nXW; k++) for (let j = xwSt[k]; j < xwSt[k + 1]; j++) {
    const s = xwSeg[j]; segLists[s].push([xwSv[j], k]);
    // a walk across a signalised approach waits for that approach's red
    if (XW_SIGN[k] < 0) {
      if (s < nLane && (S_F[s] & SF_SIG)) { XW_SIGN[k] = S_NODE[s]; XW_PHASE[k] = S_PH[s]; }
      else if (s >= nLane && SIG[S_NODE[s]]) { const inl = findPrev(s); if (inl >= 0 && (S_F[inl] & SF_SIG)) { XW_SIGN[k] = S_NODE[s]; XW_PHASE[k] = S_PH[inl]; } }
    }
  }
  SEGX_ST = new Int32Array(nSeg + 1); for (let s = 0; s < nSeg; s++) { segLists[s].sort((a, b) => a[0] - b[0]); SEGX_ST[s + 1] = SEGX_ST[s] + segLists[s].length; }
  SEGX_K = new Int32Array(SEGX_ST[nSeg]); SEGX_S = new Float32Array(SEGX_ST[nSeg]);
  for (let s = 0, j = 0; s < nSeg; s++) for (const [sv, k] of segLists[s]) { SEGX_S[j] = sv; SEGX_K[j++] = k; }
  const edgLists = Array.from({ length: nPE }, () => []);
  for (let k = 0; k < nXW; k++) edgLists[XW_E[k]].push(k);
  EDGX_ST = new Int32Array(nPE + 1); for (let e = 0; e < nPE; e++) EDGX_ST[e + 1] = EDGX_ST[e] + edgLists[e].length;
  EDGX_K = new Int32Array(EDGX_ST[nPE]); for (let e = 0, j = 0; e < nPE; e++) for (const k of edgLists[e]) EDGX_K[j++] = k;
  // areas, spots, stops
  const ab = A('areas');
  AREAS = H.areas.map((a) => {
    const mask = ab.subarray(a.off, a.off + a.nx * a.nz), free = [];
    for (let i = 0; i < mask.length; i++) if (mask[i]) free.push(i);
    return { ...a, mask: new Uint8Array(mask), free: Int32Array.from(free), y: new Float32Array(a.nx * a.nz) };
  });
  SPOTS = H.spots.map((s) => ({ ...s, n: 0, slots: new Int32Array(6).fill(-1) }));
  CSTOPS = H.cartStops;
  const bl = Array.from({ length: nSeg }, () => []);
  for (const [s, sv] of H.busStops) bl[s].push(sv);
  BSTOPS_ST = new Int32Array(nSeg + 1); for (let s = 0; s < nSeg; s++) { bl[s].sort((a, b) => a - b); BSTOPS_ST[s + 1] = BSTOPS_ST[s] + bl[s].length; }
  BSTOPS_S = new Float32Array(BSTOPS_ST[nSeg]); for (let s = 0, j = 0; s < nSeg; s++) for (const v of bl[s]) BSTOPS_S[j++] = v;
  return H;
}
function findPrev(conn) { for (let s = 0; s < nLane; s++) for (let j = NXT_ST[s]; j < NXT_ST[s + 1]; j++) if (NXT[j] === conn) return s; return -1; }
function nearestPointY(x, z) {
  let b = 0, bd = 1e18;
  for (let e = 0; e < nPE; e++) for (let i = E_P0[e]; i < E_P0[e] + E_NP[e]; i++) { const d = (PX[i] - x) ** 2 + (PZ[i] - z) ** 2; if (d < bd) { bd = d; b = i; } }
  return PY[b];
}
function arcs(p0, np) { PS[p0] = 0; for (let i = 1; i < np; i++) PS[p0 + i] = PS[p0 + i - 1] + Math.hypot(PX[p0 + i] - PX[p0 + i - 1], PZ[p0 + i] - PZ[p0 + i - 1]); }

// ------------------------------------------------------------------ heights
// Ground heights of every graph point and wander cell are baked (heights.bin, Int16 cm; -32768 = blocked cell) from the
// map's own walk sampler by bake() below, because that sampler costs ~1-3 ms per call on the full map (70 s for all
// points). Without the file (or after the graph changed) they are sampled here, time-sliced.
async function loadHeights() {
  const r = await fetch(new URL(`./heights.bin?v=${VER}`, import.meta.url)).catch(() => null);
  if (!r || !r.ok) return false;
  const h = new Int16Array(await r.arrayBuffer());
  let need = NPTS; for (const a of AREAS) need += a.nx * a.nz;
  if (h.length !== need + 2 * nPE && h.length !== need) { console.warn('[life] heights.bin does not match the graph: resampling'); return false; }
  for (let i = 0; i < NPTS; i++) PY[i] = h[i] / 100;
  let j = NPTS;
  for (const a of AREAS) {
    const keep = [];
    for (let c = 0; c < a.nx * a.nz; c++, j++) {
      if (h[j] === -32768) { a.mask[c] = 0; continue; }
      a.y[c] = h[j] / 100; if (a.mask[c]) keep.push(c);
    }
    a.free = Int32Array.from(keep);
  }
  if (h.length > need) for (let e = 0; e < nPE; e++, j += 2) { E_LO[e] = h[j] / 100; E_RO[e] = h[j + 1] / 100; }
  return true;
}
// Dev only (run from the console / a headless check, after the map has loaded): where the rendered ground under a
// plaza cell or a walk's band edge is lawn, planting or bare terrain (not paving), block the cell / narrow the band.
async function surfaceTester() {
  const B = window.__BERKELEY__, T = [];
  const add = (root) => { root.updateMatrixWorld(true); T.push({ root, box: new THREE.Box3().setFromObject(root) }); };
  add(B.layers.terrain); add(B.layers.site);
  for (const L of B.landmarks) add(await L.variants.day);
  const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), org = new THREE.Vector3(), list = [];
  const SOFT = /lawn|grass|turf|mulch|bed|soil|planting|shrub|wood_floor|woodland|hedge|leaf|foliage/i;
  const paved = (x, z, y) => {
    list.length = 0;
    for (const t of T) if (x >= t.box.min.x && x <= t.box.max.x && z >= t.box.min.z && z <= t.box.max.z) list.push(t.root);
    org.set(x, y + 1.0, z); rc.set(org, down); rc.far = 2.5;
    const hits = rc.intersectObjects(list, true);
    for (const hh of hits) {
      if (hh.face && hh.face.normal.y < 0.3) continue;
      let ob = hh.object, terr = false;
      for (let p = ob; p; p = p.parent) if (p === B.layers.terrain) { terr = true; break; }
      if (terr) return false;
      const nm = (ob.name || '') + ' ' + ((ob.material && ob.material.name) || '');
      return !SOFT.test(nm);
    }
    return false;
  };
  return paved;
}
async function bakeSurfaces() {
  const paved = await surfaceTester();
  let nCells = 0, nBlocked = 0, nNarrow = 0;
  for (const a of AREAS) {
    if (a.kind === 'lawn') continue;
    const keep = [];
    for (const c of a.free) {
      const x = a.x0 + ((c % a.nx) + 0.5) * a.cs, z = a.z0 + (((c / a.nx) | 0) + 0.5) * a.cs;
      nCells++;
      if (paved(x, z, a.y[c])) keep.push(c); else { a.mask[c] = 0; nBlocked++; }
    }
    a.free = Int32Array.from(keep);
  }
  for (let e = 0; e < nPE; e++) {
    if (E_F[e] & F_GLADE) continue;
    const p0 = E_P0[e], np = E_NP[e], L = E_LEN[e];
    for (const side of [1, -1]) {
      let w = side > 0 ? E_RO[e] : E_LO[e];
      while (w > 0.3) {
        let bad = 0, n = 0;
        for (let s = Math.min(1.2, L / 2); s < L - 1.0; s += 2.0) {
          locate(p0, np, s, 0);
          const x = _x - _tz * w * side, z = _z + _tx * w * side;
          n++; if (!paved(x, z, _y)) bad++;
        }
        if (bad <= Math.max(0, n * 0.1)) break;
        w = w > 1.2 ? w * 0.6 : 0; nNarrow++;
      }
      if (side > 0) E_RO[e] = w; else E_LO[e] = w;
    }
  }
  return { nCells, nBlocked, nNarrow };
}
function bake() {
  let need = NPTS; for (const a of AREAS) need += a.nx * a.nz;
  const h = new Int16Array(need + 2 * nPE);
  for (let i = 0; i < NPTS; i++) h[i] = Math.round(PY[i] * 100);
  let j = NPTS;
  for (const a of AREAS) for (let c = 0; c < a.nx * a.nz; c++, j++) h[j] = a.mask[c] ? Math.round(a.y[c] * 100) : -32768;
  for (let e = 0; e < nPE; e++, j += 2) { h[j] = Math.round(E_LO[e] * 100); h[j + 1] = Math.round(E_RO[e] * 100); }
  const u8 = new Uint8Array(h.buffer); let bin = '';
  for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  return btoa(bin);
}
function smoothPolylines() {
  // spikes (a bench or planter right on the line): median of 3 along every polyline; bridges: straight between the abutments
  const fix = (p0, np) => {
    if (np >= 3) {
      let a = PY[p0], b = PY[p0 + 1];
      for (let i = 1; i < np - 1; i++) { const c = PY[p0 + i + 1]; PY[p0 + i] = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)); a = b; b = c; }
    }
    let i = 0;
    while (i < np) {
      if (!PF[p0 + i]) { i++; continue; }
      let j = i; while (j < np && PF[p0 + j]) j++;
      const ia = i > 0 ? i - 1 : i, ib = j < np ? j : np - 1;
      for (let k = i; k < j; k++) { const u = ib > ia ? (k - ia) / (ib - ia) : 0; PY[p0 + k] = PY[p0 + ia] + (PY[p0 + ib] - PY[p0 + ia]) * u; }
      i = j;
    }
  };
  for (let e = 0; e < nPE; e++) fix(E_P0[e], E_NP[e]);
  for (let s = 0; s < nSeg; s++) fix(S_P0[s], S_NP[s]);
}
// ------------------------------------------------------------------ walkable truth (baked heights check + runtime correction)
// The player's collider (player/collide.js: grid + BVH, no allocation, ~10 us a ray) knows the surface a person really
// stands on: paving, steps, slabs, bridge decks, terrain, but not trees, props, water. walkTop() is the highest such
// surface at or below ref + up (a short reach, so no roof, canopy or bridge overhead can win). The bake (bakeTruth)
// fixes every stored height with it; correctGround() keeps the people near the camera on it at run time, so a later
// change to the ground can not sink anyone for long.
let COL = null;
function getCol() {
  if (COL) return COL;
  const P = window.__PLAYER__;
  if (P && P.collider && P.collider.ready) COL = P.collider;
  return COL;
}
function walkTop(x, z, ref, up) {
  const t = COL.cast(x, ref + up, z, 0, -1, 0, 60, 1);
  return t < Infinity ? ref + up - t : NaN;
}
// dev/audit truth: the highest surface within reach that has 1.8 m of clear air above it (a stricter rule than walkTop, to
// check the bake against: it also refuses the floor under a stair or a slab)
function walkTopClear(x, z, ref, up) {
  let from = ref + up;
  for (let k = 0; k < 6; k++) {
    const t = COL.cast(x, from, z, 0, -1, 0, 60, 1);
    if (!(t < Infinity)) return NaN;
    const g = from - t;
    if (COL.cast(x, g + 0.03, z, 0, 1, 0, 1.8, 0) === Infinity) return g;
    from = g - 0.04;
  }
  return NaN;
}
const CORR_NEAR2 = 70 * 70, CORR_PER_FRAME = 6, CORR_SCAN = 500;
let corrCur = 0, corrT = 0, corrOn = true;
function correctGround(dt) {
  if (!COL) { corrT -= dt; if (corrT > 0) return; corrT = 1; if (!getCol()) return; }
  const T = NPA + NWA + nStatic;
  let budget = CORR_PER_FRAME;
  for (let n = 0; n < CORR_SCAN && budget > 0; n++) {
    let c = corrCur++; if (corrCur >= T) corrCur = 0;
    let x, z, y, arr, k;
    if (c < NPA) { if (!aOn[c]) continue; x = aX[c]; z = aZ[c]; y = aY[c]; arr = aCy; k = c; }
    else if ((c -= NPA) < NWA) { if (!wOn[c]) continue; x = wX[c]; z = wZ[c]; y = wY[c]; arr = wCy; k = c; }
    else { c -= NWA; if (!stOn[c]) continue; x = stX[c]; z = stZ[c]; y = stY[c]; arr = stCy; k = c; }
    const dx = x - camX, dz = z - camZ;
    if (dx * dx + dz * dz > CORR_NEAR2) continue;
    budget--;
    const g = walkTop(x, z, y + arr[k], 1.0);
    if (g !== g) continue;
    const tgt = g - y, d = tgt - arr[k];
    arr[k] = Math.abs(d) > 0.6 || Math.abs(arr[k]) < 1e-6 ? tgt : arr[k] + d * 0.6;
    if (arr[k] > 2.5) arr[k] = 2.5; else if (arr[k] < -2.5) arr[k] = -2.5;
  }
}
// One-command re-bake (see opus/gen/rebake.py): every stored height (graph points, wander cells) is replaced by the
// walkable truth at or below old + up (1.3 m); polylines are then median-filtered and bridges straightened as before.
// Returns the distribution of the changes.
async function bakeTruth(up = 1.3, onProgress) {
  if (!getCol()) throw new Error('collider not ready');
  const before = PY.slice(0, NPTS), dl = [], bad = [];
  for (let i = 0; i < NPTS; i++) {
    const g = walkTop(PX[i], PZ[i], PY[i], up);
    if (g === g) { dl.push(g - PY[i]); PY[i] = g; } else bad.push(i);
    if ((i & 255) === 0 && onProgress) onProgress(i / NPTS);
  }
  // a pick that jumps off its neighbours (a roof or canopy edge within reach, a bench-top) is looked up again near the
  // neighbours' level with a short reach, so only a surface that continues the walk can win
  let spikes = 0;
  const despike = (p0, np) => {
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < np; i++) {
      if (PF[p0 + i]) continue;
      const a = []; for (let k = i - 3; k <= i + 3; k++) if (k !== i && k >= 0 && k < np) a.push(PY[p0 + k]);
      if (a.length < 2) continue;
      a.sort((u, v) => u - v); const m = (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
      if (Math.abs(PY[p0 + i] - m) > 0.5) { const g = walkTop(PX[p0 + i], PZ[p0 + i], m, 0.6); PY[p0 + i] = g === g ? g : m; spikes++; }
    }
  };
  for (let e = 0; e < nPE; e++) despike(E_P0[e], E_NP[e]);
  for (let sg = 0; sg < nSeg; sg++) despike(S_P0[sg], S_NP[sg]);
  smoothPolylines();
  let cells = 0, cellsBad = 0, cellSpikes = 0; const cd = [];
  for (const a of AREAS) {
    for (let q = 0; q < a.free.length; q++) {
      const c = a.free[q], x = a.x0 + ((c % a.nx) + 0.5) * a.cs, z = a.z0 + (((c / a.nx) | 0) + 0.5) * a.cs;
      const g = walkTop(x, z, a.y[c], up); cells++;
      if (g === g) { cd.push(g - a.y[c]); a.y[c] = g; } else cellsBad++;
    }
    // the same for cells: against the median of the free neighbours
    for (let q = 0; q < a.free.length; q++) {
      const c = a.free[q], ci = c % a.nx, cj = (c / a.nx) | 0, nb = [];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const i2 = ci + di, j2 = cj + dj;
        if (i2 >= 0 && j2 >= 0 && i2 < a.nx && j2 < a.nz && a.mask[j2 * a.nx + i2]) nb.push(a.y[j2 * a.nx + i2]);
      }
      if (nb.length < 3) continue;
      nb.sort((u, v) => u - v); const m = (nb[(nb.length - 1) >> 1] + nb[nb.length >> 1]) / 2;
      if (Math.abs(a.y[c] - m) > 0.6) { const g = walkTop(a.x0 + (ci + 0.5) * a.cs, a.z0 + (cj + 0.5) * a.cs, m, 0.6); a.y[c] = g === g ? g : m; cellSpikes++; }
    }
  }
  const stat = (v) => { v = Float64Array.from(v).sort(); const n = v.length, at = (p) => v[Math.min(n - 1, Math.floor(p * n))]; return { n, min: v[0], p5: at(0.05), med: at(0.5), p95: at(0.95), max: v[n - 1], up15: v.filter((q) => q > 0.15).length, down15: v.filter((q) => q < -0.15).length, big: v.filter((q) => Math.abs(q) > 1).length }; };
  return { pts: stat(dl), cells: stat(cd), ptsNoHit: bad.length, cellsNoHit: cellsBad, spikes, cellSpikes };
}
async function sampleHeights(onProgress) {
  const slice = window.__LIFE_SLICE__ || 25;      // (a bake run sets a long slice)
  let t = performance.now();
  for (let i = 0; i < NPTS; i++) {
    PY[i] = o.groundY(PX[i], PZ[i]);
    if ((i & 31) === 0 && performance.now() - t > slice) { onProgress(i / NPTS); await frame(); t = performance.now(); }
  }
  smoothPolylines();
  const ta = performance.now(); let na = 0;
  // area cells: blocked where something stands on the ground (bench, planter, wall: > 0.3 m above the terrain)
  for (const a of AREAS) {
    const keep = [];
    for (let q = 0; q < a.free.length; q++) {
      const c = a.free[q], ci = c % a.nx, cj = (c / a.nx) | 0, x = a.x0 + (ci + 0.5) * a.cs, z = a.z0 + (cj + 0.5) * a.cs;
      const g = o.groundY(x, z), tt = o.terrainY(x, z);
      a.y[c] = g;
      if (g - tt > 0.3 && a.kind !== 'lawn') a.mask[c] = 0; else keep.push(c);
      if ((q & 15) === 0 && performance.now() - t > slice) { await frame(); t = performance.now(); }
      na++;
    }
    a.free = Int32Array.from(keep);
  }
}
const frame = () => new Promise((r) => setTimeout(r, 0));

// ------------------------------------------------------------------ polyline lookups (results in module scratch)
let _x = 0, _y = 0, _z = 0, _tx = 0, _tz = 1, _sl = 0;
function locate(p0, np, s, k) {
  const last = np - 2;
  if (k > last) k = last; if (k < 0) k = 0;
  while (k < last && PS[p0 + k + 1] < s) k++;
  while (k > 0 && PS[p0 + k] > s) k--;
  const a = p0 + k, b = a + 1, L = PS[b] - PS[a];
  let t = L > 1e-6 ? (s - PS[a]) / L : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const il = L > 1e-6 ? 1 / L : 0;
  _tx = (PX[b] - PX[a]) * il; _tz = (PZ[b] - PZ[a]) * il; _sl = (PY[b] - PY[a]) * il;
  _x = PX[a] + (PX[b] - PX[a]) * t; _z = PZ[a] + (PZ[b] - PZ[a]) * t; _y = PY[a] + (PY[b] - PY[a]) * t;
  return k;
}
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// ------------------------------------------------------------------ instanced meshes
const M = {}, MESHES = [];      // name -> { mesh, n, m: matrix array, attrs }
function makeMesh(name, geo, mat, cap, attrs) {
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.count = 0;
  const rec = { mesh, n: 0, m: mesh.instanceMatrix.array, attrs: {} };
  for (const [k, size] of attrs) {
    const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
    at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, at); rec.attrs[k] = at;
  }
  group.add(mesh); M[name] = rec; MESHES.push(rec);
  return rec;
}
function flush(rec) {
  const { mesh, n } = rec;
  mesh.count = n; if (rec.hull) rec.hull.count = n;
  if (n) {
    const im = mesh.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, n * 16); im.needsUpdate = true;
    for (const k in rec.attrs) { const a = rec.attrs[k]; a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
  rec.n = 0;
}
// matrix = T * Ry(yaw) * Rx(pitch) * Rz(roll) * S
function putMatrix(rec, x, y, z, yaw, pitch, roll, sc) {
  const te = rec.m, o16 = rec.n * 16;
  const ca = Math.cos(yaw), sa = Math.sin(yaw);
  if (pitch === 0 && roll === 0) {
    te[o16] = ca * sc; te[o16 + 1] = 0; te[o16 + 2] = -sa * sc; te[o16 + 3] = 0;
    te[o16 + 4] = 0; te[o16 + 5] = sc; te[o16 + 6] = 0; te[o16 + 7] = 0;
    te[o16 + 8] = sa * sc; te[o16 + 9] = 0; te[o16 + 10] = ca * sc; te[o16 + 11] = 0;
  } else {
    const cb = Math.cos(pitch), sb = Math.sin(pitch), cc = Math.cos(roll), sc_ = Math.sin(roll);
    // Ry*Rx
    const r00 = ca, r01 = sa * sb, r02 = sa * cb, r10 = 0, r11 = cb, r12 = -sb, r20 = -sa, r21 = ca * sb, r22 = ca * cb;
    // * Rz: columns 0,1 mix
    te[o16] = (r00 * cc + r01 * sc_) * sc; te[o16 + 1] = (r10 * cc + r11 * sc_) * sc; te[o16 + 2] = (r20 * cc + r21 * sc_) * sc; te[o16 + 3] = 0;
    te[o16 + 4] = (-r00 * sc_ + r01 * cc) * sc; te[o16 + 5] = (-r10 * sc_ + r11 * cc) * sc; te[o16 + 6] = (-r20 * sc_ + r21 * cc) * sc; te[o16 + 7] = 0;
    te[o16 + 8] = r02 * sc; te[o16 + 9] = r12 * sc; te[o16 + 10] = r22 * sc; te[o16 + 11] = 0;
  }
  te[o16 + 12] = x; te[o16 + 13] = y; te[o16 + 14] = z; te[o16 + 15] = 1;
}

// ------------------------------------------------------------------ looks
const SHIRTS = [0x1d3557, 0xf1faee, 0xe63946, 0x2a9d8f, 0x264653, 0xe9c46a, 0x8d99ae, 0x003262, 0xfdb515, 0x111111, 0x6d597a,
  0xb56576, 0x3a5a40, 0xdad7cd, 0x9c6644, 0x457b9d, 0xffffff, 0x7f5539, 0x335c67, 0xbc4749];
const PANTS = [0x22223b, 0x1b263b, 0x3d405b, 0x2b2d42, 0x5c677d, 0x14213d, 0x6b705c, 0xa5a58d, 0x111111, 0x3a3a3a, 0x7f6a55, 0x274c77];
const CAR_PAINT = [[0xf2f2f0, 25], [0x141416, 20], [0x6b6e72, 17], [0xb8bbbe, 15], [0x1f3a68, 9], [0x8e1616, 8], [0x2e4a3a, 2], [0xc9b99a, 2], [0x4a2e22, 2]];
function pick(list) { let t = 0; for (const [, w] of list) t += w; let r = rnd() * t; for (const [c, w] of list) { r -= w; if (r <= 0) return c; } return list[0][0]; }
const pedLook = new Float32Array((N_WALK + N_WANDER + N_STATIC + N_USER + N_CART * 3 + N_RSCOOT + 2 + N_EX) * 4);
const pedScale = new Float32Array(pedLook.length / 4);
function makeLook(i) {
  const sh = SHIRTS[(rnd() * SHIRTS.length) | 0], pa = PANTS[(rnd() * PANTS.length) | 0];
  pedLook[4 * i] = sh; pedLook[4 * i + 1] = pa; pedLook[4 * i + 2] = ((rnd() * 6) | 0) * 16 + ((rnd() * 6) | 0);
  pedLook[4 * i + 3] = rnd() < 0.42 ? 1 + ((rnd() * 6) | 0) : 0;
  pedScale[i] = 0.92 + rnd() * 0.16;
}
let pedFS = 1;          // scale of the next person drawn (a fade-in safety net for anyone switched on)
const PED_LOD2 = 30 * 30;       // beyond 30 m a person is drawn with the 100-triangle far LOD
function putPed(lookIdx, x, y, z, yaw, phase, amp, pose) {
  const r = ((x - camX) * (x - camX) + (z - camZ) * (z - camZ) > PED_LOD2) ? M.pedlod : M.ped;
  putMatrix(r, x, y, z, yaw, pose === 2 ? phase : 0, 0, 1);    // riding a scooter: phase = the scooter's pitch
  const a = r.attrs.aAnim.array, l = r.attrs.aLook.array, o4 = r.n * 4, i4 = lookIdx * 4;
  a[o4] = phase; a[o4 + 1] = amp; a[o4 + 2] = pose; a[o4 + 3] = pedScale[lookIdx] * pedFS;
  l[o4] = pedLook[i4]; l[o4 + 1] = pedLook[i4 + 1]; l[o4 + 2] = pedLook[i4 + 2]; l[o4 + 3] = pedLook[i4 + 3];
  r.n++;
}
function putVeh(rec, x, y, z, yaw, pitch, roll, paint, brake, acc, lights) {
  putMatrix(rec, x, y, z, yaw, pitch, roll, 1);
  const p = rec.attrs.aPaint.array, s = rec.attrs.aState.array, o3 = rec.n * 3, o4 = rec.n * 4;
  p[o3] = ((paint >> 16) & 255) / 255; p[o3 + 1] = ((paint >> 8) & 255) / 255; p[o3 + 2] = (paint & 255) / 255;
  s[o4] = brake; s[o4 + 1] = acc; s[o4 + 2] = lights; s[o4 + 3] = 0;
  rec.n++;
}
// sRGB hex -> linear for the paint attribute (the material works in linear space)
function lin(hex) {
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const r = f((hex >> 16) & 255), g = f((hex >> 8) & 255), b = f(hex & 255);
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

// ------------------------------------------------------------------ camera, frustum, player
const frustum = { p: new Float32Array(24) };
let camX = 0, camY = 0, camZ = 0, walk = false, plX = 0, plZ = 0, frameNo = 0, nowS = 0;
let _mat4 = null;
function setFrustum() {
  _mat4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const me = _mat4.elements, p = frustum.p;
  const set = (i, a, b, c, d) => { const l = Math.hypot(a, b, c); p[4 * i] = a / l; p[4 * i + 1] = b / l; p[4 * i + 2] = c / l; p[4 * i + 3] = d / l; };
  set(0, me[3] - me[0], me[7] - me[4], me[11] - me[8], me[15] - me[12]);
  set(1, me[3] + me[0], me[7] + me[4], me[11] + me[8], me[15] + me[12]);
  set(2, me[3] + me[1], me[7] + me[5], me[11] + me[9], me[15] + me[13]);
  set(3, me[3] - me[1], me[7] - me[5], me[11] - me[9], me[15] - me[13]);
  set(4, me[3] - me[2], me[7] - me[6], me[11] - me[10], me[15] - me[14]);
  set(5, me[3] + me[2], me[7] + me[6], me[11] + me[10], me[15] + me[14]);
}
function visible(x, y, z, r, maxD) {
  const dx = x - camX, dy = y - camY, dz = z - camZ;
  if (dx * dx + dy * dy + dz * dz > maxD * maxD) return false;
  const p = frustum.p;
  for (let i = 0; i < 24; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false;
  return true;
}

// ------------------------------------------------------------------ crosswalk state
let xwPeds, xwCar, xwNear, xwWait, xwWaitPrev;
function sigGreen(node, phase) {      // 0 green, 1 yellow, 2 red, for an approach of the given phase
  const G = 17, Y = 4, cyc = 2 * (G + Y);
  let u = (nowS + NODE_OFF[node]) % cyc;
  if (phase === 1) u = (u + G + Y) % cyc;
  return u < G ? 0 : u < G + Y ? 1 : 2;
}
function xwBlocked(k) {
  if (xwCar[k] || xwNear[k]) return true;
  if (XW_SIGN[k] >= 0 && sigGreen(XW_SIGN[k], XW_PHASE[k]) !== 2) return true;   // walk only on the cars' red
  return false;
}

// ------------------------------------------------------------------ routing fields (Dijkstra from a destination)
const fields = new Map();
let hpN, hpD, dist;
function field(dest, mask) {
  const key = dest * 4 + (mask === F_CART ? 1 : mask === F_SCOOT ? 2 : 0);
  let f = fields.get(key);
  if (f) return f;
  f = new Int32Array(nPN).fill(-1);
  dist.fill(1e30);
  let hn = 0;
  const push = (n, d) => { let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hpD[p] <= d) break; hpN[i] = hpN[p]; hpD[i] = hpD[p]; i = p; } hpN[i] = n; hpD[i] = d; };
  const pop = () => {
    const n = hpN[0], ln = hpN[--hn], ld = hpD[hn]; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hpD[c + 1] < hpD[c]) c++; if (hpD[c] >= ld) break; hpN[i] = hpN[c]; hpD[i] = hpD[c]; i = c; }
    hpN[i] = ln; hpD[i] = ld; return n;
  };
  dist[dest] = 0; push(dest, 0);
  while (hn > 0) {
    const d0 = hpD[0], u = pop();
    if (d0 > dist[u]) continue;
    for (let j = ADJ_ST[u]; j < ADJ_ST[u + 1]; j++) {
      const c = ADJ[j], e = c >> 1;
      if (mask && !(E_F[e] & mask)) continue;
      const v = (c & 1) ? E_A[e] : E_B[e];
      const nd = d0 + E_LEN[e] * ((E_F[e] & F_STEPS) ? 1.6 : 1) * ((E_F[e] & F_GLADE) && mask ? 3 : 1);
      if (nd < dist[v]) { dist[v] = nd; f[v] = e * 2 + (v === E_A[e] ? 0 : 1); push(v, nd); }
    }
  }
  fields.set(key, f);
  return f;
}

// ------------------------------------------------------------------ path agents: walkers, scooter users, carts
const K_PED = 0, K_USER = 1, K_CART = 2;
const NPA = N_WALK + N_USER + N_CART;
const aK = new Uint8Array(NPA), aE = new Int32Array(NPA), aDir = new Int8Array(NPA), aS = new Float32Array(NPA), aKc = new Int32Array(NPA);
const aV = new Float32Array(NPA), aVc = new Float32Array(NPA), aU = new Float32Array(NPA), aUT = new Float32Array(NPA), aWait = new Float32Array(NPA);
const aXW = new Int32Array(NPA).fill(-1), aX = new Float32Array(NPA), aY = new Float32Array(NPA), aZ = new Float32Array(NPA), aYaw = new Float32Array(NPA);
const aPh = new Float32Array(NPA), aAmp = new Float32Array(NPA), aOn = new Uint8Array(NPA), aLook = new Int32Array(NPA), aAcc = new Float32Array(NPA);
// smoothed motion: the path tangent the side offset hangs from, the heading's angular velocity, last drawn position
const aTn = new Float32Array(NPA), aTnV = new Float32Array(NPA), aYawV = new Float32Array(NPA), aPX = new Float32Array(NPA), aPZ = new Float32Array(NPA);
const aDest = new Int32Array(NPA).fill(-1), aMask = new Uint8Array(NPA), aState = new Uint8Array(NPA), aT = new Float32Array(NPA), aTgt = new Int32Array(NPA).fill(-1);
const aSc = new Int32Array(NPA).fill(-1), aPass = new Uint8Array(NPA), aHold = new Uint8Array(NPA);
// dodging the player's vehicle: a sideways offset (walked back slowly) and a little hop with the arms up
const aDgX = new Float32Array(NPA), aDgZ = new Float32Array(NPA), aHop = new Float32Array(NPA);
// user states
const U_STROLL = 0, U_TO_SCOOT = 1, U_PICK = 2, U_RIDE = 3, U_PARK = 4;

function edgeSide(e, dir, right) {          // travel-frame lateral limits
  return right ? (dir > 0 ? E_RO[e] : E_LO[e]) : (dir > 0 ? E_LO[e] : E_RO[e]);
}
function pickLateral(i) {
  const e = aE[i], d = aDir[i], rl = edgeSide(e, d, true), ll = edgeSide(e, d, false);
  if (aK[i] === K_CART) { aUT[i] = Math.min(rl, (E_F[e] & F_SERV) ? 1.0 : 0.0) - Math.min(ll, 0); return; }
  if (aK[i] === K_USER && aState[i] === U_RIDE) { aUT[i] = rl * 0.55; return; }
  aUT[i] = rnd() < 0.8 ? rl * (0.2 + 0.75 * rnd()) : -ll * rnd();
}
function enterEdge(i, code, fromNode) {
  const e = code >> 1, d = (code & 1) ? -1 : 1;
  aE[i] = e; aDir[i] = d; aS[i] = d > 0 ? 0 : E_LEN[e]; aKc[i] = d > 0 ? 0 : E_NP[e] - 2;
  pickLateral(i);
}
// a random next edge at a node, weighted by popularity (no U-turn unless it is a dead end)
function randomNext(i, node) {
  const e0 = aE[i], k = aK[i], mask = k === K_CART ? F_CART : (k === K_USER && aState[i] === U_RIDE) ? F_SCOOT : 0;
  let tot = 0;
  for (let j = ADJ_ST[node]; j < ADJ_ST[node + 1]; j++) {
    const e = ADJ[j] >> 1;
    if (mask && !(E_F[e] & mask)) continue;
    tot += (e === e0 ? 0.03 : 1) * E_POP[e] * ((E_F[e] & F_STEPS) ? 0.6 : 1) * ((E_F[e] & F_GLADE) ? 0.5 : 1);
  }
  if (tot <= 0) return e0 * 2 + (aDir[i] > 0 ? 1 : 0);      // turn back
  let r = rnd() * tot;
  for (let j = ADJ_ST[node]; j < ADJ_ST[node + 1]; j++) {
    const e = ADJ[j] >> 1;
    if (mask && !(E_F[e] & mask)) continue;
    r -= (e === e0 ? 0.03 : 1) * E_POP[e] * ((E_F[e] & F_STEPS) ? 0.6 : 1) * ((E_F[e] & F_GLADE) ? 0.5 : 1);
    if (r <= 0) return ADJ[j];
  }
  return ADJ[ADJ_ST[node]];
}
function spawnOnGraph(i, mask) {
  // random edge weighted by length x popularity
  for (let tries = 0; tries < 40; tries++) {
    const e = (rnd() * nPE) | 0;
    if (mask && !(E_F[e] & mask)) continue;
    if (rnd() * 12 > E_POP[e] * Math.min(1, E_LEN[e] / 15)) continue;
    aE[i] = e; aDir[i] = rnd() < 0.5 ? 1 : -1; aS[i] = rnd() * E_LEN[e]; aKc[i] = 0;
    pickLateral(i); aU[i] = aUT[i];
    return;
  }
  aE[i] = 0; aDir[i] = 1; aS[i] = 0;
}
function leaveXW(i) { if (aXW[i] >= 0) { xwPeds[aXW[i]]--; aXW[i] = -1; } }

// ---- scooters (shared): parked at a spot slot, ridden by a user, or riding the road (vehicle sim)
const scState = new Uint8Array(N_SCOOTER), scSpot = new Int32Array(N_SCOOTER).fill(-1), scSlot = new Int32Array(N_SCOOTER), scRoll = new Float32Array(N_SCOOTER);
const scUser = new Int32Array(N_SCOOTER).fill(-1), scBrand = new Int32Array(N_SCOOTER), scRes = new Int32Array(N_SCOOTER).fill(-1);
const scX = new Float32Array(N_SCOOTER), scY = new Float32Array(N_SCOOTER), scZ = new Float32Array(N_SCOOTER), scYaw = new Float32Array(N_SCOOTER);
const BRANDS = [0x1fb5a8, 0x7a3fd1, 0xff6a2b, 0x1b1b1b];    // fictional fleets (teal, violet, orange) + private black
let BRANDS_LIN = BRANDS, CART_BLUE = 0;
function parkAt(sc, sp) {
  const S = SPOTS[sp];
  let slot = -1; for (let q = 0; q < 6; q++) if (S.slots[q] < 0) { slot = q; break; }
  if (slot < 0) return false;
  S.slots[slot] = sc; S.n++;
  scState[sc] = 0; scSpot[sc] = sp; scSlot[sc] = slot; scUser[sc] = -1; scRes[sc] = -1;
  scRoll[sc] = rnd() < 0.12 ? (rnd() < 0.5 ? 1.45 : -1.45) : 0;          // some get knocked over
  const off = (slot - 2.5) * 0.62;
  scX[sc] = S.x + S.ux * off; scZ[sc] = S.z + S.uz * off;
  const base = Math.atan2(S.ux, S.uz);
  scYaw[sc] = S.perp ? base + S.side * Math.PI / 2 + (rnd() - 0.5) * 0.4 : base + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.3;
  locate(E_P0[S.edge], E_NP[S.edge], S.s, 0); scY[sc] = _y;
  return true;
}
function unpark(sc) {
  const sp = scSpot[sc];
  if (sp >= 0) { SPOTS[sp].slots[scSlot[sc]] = -1; SPOTS[sp].n--; }
  scSpot[sc] = -1;
}

// ---- users: plan a trip: nearest spot with a free scooter -> a spot elsewhere
function planTrip(i) {
  const x = aX[i], z = aZ[i];
  let best = -1, bd = 1e18;
  for (let s = 0; s < SPOTS.length; s++) {
    const S = SPOTS[s]; if (S.n <= 0) continue;
    let has = false; for (let q = 0; q < 6; q++) { const sc = S.slots[q]; if (sc >= 0 && scRes[sc] < 0) { has = true; break; } }
    if (!has) continue;
    const d = (S.x - x) ** 2 + (S.z - z) ** 2;
    if (d < bd && d < 320 * 320) { bd = d; best = s; }
  }
  if (best < 0) return false;
  const S = SPOTS[best];
  for (let q = 0; q < 6; q++) { const sc = S.slots[q]; if (sc >= 0 && scRes[sc] < 0) { scRes[sc] = i; aSc[i] = sc; break; } }
  aTgt[i] = best; aState[i] = U_TO_SCOOT; aDest[i] = E_A[S.edge]; aMask[i] = 0;
  return true;
}
function pickDestSpot(i, from) {
  const S0 = SPOTS[from];
  for (let t = 0; t < 30; t++) {
    const s = (rnd() * SPOTS.length) | 0; if (s === from) continue;
    const S = SPOTS[s], d = Math.hypot(S.x - S0.x, S.z - S0.z);
    if (d < 120 || d > 750 || S.n >= 6) continue;
    if (rnd() * 9 > S.pop) continue;
    const f = field(E_A[S.edge], F_SCOOT);
    if (f[E_A[S0.edge]] < 0 && E_A[S.edge] !== E_A[S0.edge]) continue;
    return s;
  }
  return -1;
}

// ------------------------------------------------------------------ wanderers (plazas, Memorial Glade) and statics
const NWA = N_WANDER;
const wA = new Int32Array(NWA), wX = new Float32Array(NWA), wZ = new Float32Array(NWA), wY = new Float32Array(NWA), wTX = new Float32Array(NWA), wTZ = new Float32Array(NWA);
const wV = new Float32Array(NWA), wWait = new Float32Array(NWA), wYaw = new Float32Array(NWA), wPh = new Float32Array(NWA), wAmp = new Float32Array(NWA), wLook = new Int32Array(NWA);
const wHop = new Float32Array(NWA), stHop = new Float32Array(N_STATIC);
const stX = new Float32Array(N_STATIC), stY = new Float32Array(N_STATIC), stZ = new Float32Array(N_STATIC), stYaw = new Float32Array(N_STATIC), stPose = new Uint8Array(N_STATIC), stLook = new Int32Array(N_STATIC), stDay = new Uint8Array(N_STATIC);
let nStatic = 0;
const aCy = new Float32Array(NPA), wCy = new Float32Array(NWA), stCy = new Float32Array(N_STATIC);   // runtime ground correction (see correctGround)
function cellFree(a, x, z) {
  const i = Math.floor((x - a.x0) / a.cs), j = Math.floor((z - a.z0) / a.cs);
  return i >= 0 && j >= 0 && i < a.nx && j < a.nz && a.mask[j * a.nx + i] === 1;
}
function cellY(a, x, z) {
  let i = Math.floor((x - a.x0) / a.cs), j = Math.floor((z - a.z0) / a.cs);
  i = i < 0 ? 0 : i >= a.nx ? a.nx - 1 : i; j = j < 0 ? 0 : j >= a.nz ? a.nz - 1 : j;
  return a.y[j * a.nx + i];
}
function wanderTarget(w) {
  const a = AREAS[wA[w]];
  for (let t = 0; t < 4; t++) {
    const c = a.free[(rnd() * a.free.length) | 0];
    const tx = a.x0 + ((c % a.nx) + 0.2 + 0.6 * rnd()) * a.cs, tz = a.z0 + (((c / a.nx) | 0) + 0.2 + 0.6 * rnd()) * a.cs;
    const dx = tx - wX[w], dz = tz - wZ[w], L = Math.hypot(dx, dz);
    if (L > 60 && t < 3) continue;
    let ok = true;
    for (let s = 1; s < L; s += 1) if (!cellFree(a, wX[w] + dx * s / L, wZ[w] + dz * s / L)) { ok = false; break; }
    if (ok) { wTX[w] = tx; wTZ[w] = tz; return; }
  }
  wTX[w] = wX[w]; wTZ[w] = wZ[w];
}

// ------------------------------------------------------------------ vehicles (cars, vans, buses, road scooters)
const T_SEDAN = 0, T_HATCH = 1, T_SUV = 2, T_VAN = 3, T_BUS = 4, T_SCOOT = 5;
const LEN = [4.6, 4.05, 4.8, 5.7, 12.2, 1.2];
const NV_SIM = N_CAR + N_RSCOOT, NV = NV_SIM + N_XCAR;     // slots NV_SIM.. only ever hold cars the player parked
const HW = [0.9, 0.875, 0.96, 1.0, 1.275, 0.3];                // half widths per type
// cSeg: >= 0 on a lane or connector, -1 inactive, -2 held by the player, -3 parked by the player
const cSeg = new Int32Array(NV).fill(-1), cS = new Float32Array(NV), cV = new Float32Array(NV), cNext = new Int32Array(NV).fill(-1), cK = new Int32Array(NV);
const cType = new Uint8Array(NV), cLen = new Float32Array(NV), cDrv = new Float32Array(NV), cStopDone = new Uint8Array(NV), cWait = new Float32Array(NV);
const cStuck = new Float32Array(NV), cClaim = new Int32Array(NV).fill(-1), cLink = new Int32Array(NV).fill(-1), cOn = new Uint8Array(NV);
const cX = new Float32Array(NV), cY = new Float32Array(NV), cZ = new Float32Array(NV), cYaw = new Float32Array(NV), cPitch = new Float32Array(NV);
const cRoll = new Float32Array(NV), cHold = new Uint8Array(NV), cParkT = new Float64Array(NV);
const cPaint = new Int32Array(NV), cAcc = new Uint8Array(NV), cBrake = new Float32Array(NV), cOff = new Float32Array(NV), cBus = new Float32Array(NV), cLook = new Int32Array(NV);
let segHead, segOcc;
const A_MAX = 1.5, B_COMF = 2.6, S0 = 2.0, TH = 1.3;

function segAdd(i, s) { cLink[i] = segHead[s]; segHead[s] = i; }
function segRemove(i, s) {
  if (segHead[s] === i) { segHead[s] = cLink[i]; return; }
  for (let j = segHead[s]; j >= 0; j = cLink[j]) if (cLink[j] === i) { cLink[j] = cLink[i]; return; }
}
function chooseNext(i, seg) {
  const a = NXT_ST[seg], b = NXT_ST[seg + 1];
  if (b <= a) return -1;
  if (b - a === 1) return NXT[a];
  let tot = 0;
  for (let j = a; j < b; j++) tot += nextW(i, NXT[j]);
  let r = rnd() * tot;
  for (let j = a; j < b; j++) { r -= nextW(i, NXT[j]); if (r <= 0) return NXT[j]; }
  return NXT[a];
}
function nextW(i, c) {
  const out = NXT[NXT_ST[c]];
  let w = (S_F[c] & SF_UTURN) ? 0.03 : 1;
  const cls = S_CLS[out];
  if (cType[i] === T_BUS && cls !== 0) w *= 0.02;
  else if (cls === 2) w *= 0.25;
  if (S_F[out] & SF_EXIT) w *= 0.6;
  return w;
}
function placeCar(i, seg, s) {
  cSeg[i] = seg; cS[i] = s; cK[i] = 0; cStopDone[i] = 0; cWait[i] = 0; cStuck[i] = 0; cClaim[i] = -1;
  segAdd(i, seg);
  if (S_F[seg] & SF_CONN) segOcc[seg]++;
  cNext[i] = chooseNext(i, seg);
  cV[i] = Math.min(S_V[seg], 8) * 0.7;
  const k = locate(S_P0[seg], S_NP[seg], s, 0); cK[i] = k;
  cX[i] = _x; cZ[i] = _z; cY[i] = _y; cYaw[i] = Math.atan2(_tx, _tz); cPitch[i] = 0;
}
function removeCar(i) {
  const s = cSeg[i];
  if (s < 0) return;
  segRemove(i, s);
  if (S_F[s] & SF_CONN) segOcc[s]--;
  if (cClaim[i] >= 0) { segOcc[cClaim[i]]--; cClaim[i] = -1; }
  cSeg[i] = -1;
}
function laneFree(seg, s0, s1) { for (let j = segHead[seg]; j >= 0; j = cLink[j]) if (cS[j] > s0 && cS[j] < s1) return false; return true; }
function respawnCar(i, initial) {
  removeCar(i);
  for (let t = 0; t < 30; t++) {
    let seg, s;
    if (initial) {
      seg = (rnd() * nLane) | 0;
      if (rnd() * 120 > S_LEN[seg]) continue;
      s = 3 + rnd() * Math.max(0, S_LEN[seg] - 6);
    } else {
      if (!ENTRIES.length) return;
      seg = ENTRIES[(rnd() * ENTRIES.length) | 0]; s = 1;
      locate(S_P0[seg], S_NP[seg], 0, 0);
      if (visible(_x, _y + 1, _z, 6, 160)) continue;          // never pop in under the viewer's nose
    }
    if (cType[i] === T_BUS && S_CLS[seg] !== 0) continue;
    if (cType[i] !== T_SCOOT && S_CLS[seg] === 2 && rnd() < 0.7) continue;
    if (!laneFree(seg, s - 9 - cLen[i], s + 9 + cLen[i])) continue;
    placeCar(i, seg, s);
    return;
  }
}

// ------------------------------------------------------------------ the Hell Yeah guy
const HY = { look: 0, y: 0, shout: 0, cool: 0, ph: 0, sprite: null, pop: 0, audioCool: 0,
  x: HELL_YEAH.x, z: HELL_YEAH.z, yaw: HELL_YEAH.yaw, s: 0, dir: 1, v: 0, amp: 0, stop: 0, sit: 0, next: 12, cx: null, cz: null, cy: null, cs: null, cn: 0, rec: null, tex: null };
// He strolls Telegraph Avenue's two sidewalks south of Bancroft (the map ends at z 414) and crosses at Bancroft: a chain of
// ped-graph edges found by their end points (so a regenerated life.bin still works), walked back and forth.
const HY_CHAIN = [[-120.2, 414, -125.6, 378.4], [-125.6, 378.4, -124, 378.5], [-124, 378.5, -114.9, 376.8], [-114.9, 376.8, -112.3, 375.8], [-112.3, 375.8, -105.9, 414]];
function hyBuildChain() {
  const xs = [], zs = [], ys = [];
  const near = (i, x, z) => (PX[i] - x) ** 2 + (PZ[i] - z) ** 2 < 1.2;
  let lx = null, lz = null;
  for (const [x0, z0, x1, z1] of HY_CHAIN) {
    let found = -1, rev = false;
    for (let e = 0; e < nPE && found < 0; e++) {
      const a = E_P0[e], b = a + E_NP[e] - 1;
      if (near(a, x0, z0) && near(b, x1, z1)) { found = e; rev = false; } else if (near(b, x0, z0) && near(a, x1, z1)) { found = e; rev = true; }
    }
    if (found < 0) return false;
    const a = E_P0[found], n = E_NP[found];
    for (let k = 0; k < n; k++) {
      const i = a + (rev ? n - 1 - k : k);
      if (lx !== null && (PX[i] - lx) ** 2 + (PZ[i] - lz) ** 2 < 0.04) continue;
      xs.push(PX[i]); zs.push(PZ[i]); ys.push(PY[i]); lx = PX[i]; lz = PZ[i];
    }
  }
  // order: west end first, i.e. as chained (south end of the west sidewalk is the start, south end of the east sidewalk the end)
  const n = xs.length; HY.cn = n; HY.cx = Float32Array.from(xs); HY.cz = Float32Array.from(zs); HY.cy = Float32Array.from(ys); HY.cs = new Float32Array(n);
  for (let i = 1; i < n; i++) HY.cs[i] = HY.cs[i - 1] + Math.hypot(HY.cx[i] - HY.cx[i - 1], HY.cz[i] - HY.cz[i - 1]);
  return n > 3;
}
let hySeg = 0;
function hyAt(s) {            // position on the chain at arc length s
  const cs = HY.cs, n = HY.cn;
  if (hySeg >= n - 1 || cs[hySeg] > s) hySeg = 0;
  while (hySeg < n - 2 && cs[hySeg + 1] < s) hySeg++;
  const t = Math.max(0, Math.min(1, (s - cs[hySeg]) / ((cs[hySeg + 1] - cs[hySeg]) || 1)));
  HY.x = HY.cx[hySeg] + (HY.cx[hySeg + 1] - HY.cx[hySeg]) * t; HY.z = HY.cz[hySeg] + (HY.cz[hySeg + 1] - HY.cz[hySeg]) * t;
  HY.y = HY.cy[hySeg] + (HY.cy[hySeg + 1] - HY.cy[hySeg]) * t;
  return Math.atan2(HY.cx[hySeg + 1] - HY.cx[hySeg], HY.cz[hySeg + 1] - HY.cz[hySeg]);     // heading of increasing s
}
function hellYeahSound(ac, vol) {
  // two syllables, synthesized: a sawtooth voice through two formant filters ("hel" - "YEAH", rising then falling)
  const t0 = ac.currentTime + 0.02, out = ac.createGain(); out.gain.value = vol; out.connect(ac.destination);
  const osc = ac.createOscillator(); osc.type = 'sawtooth';
  const f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), env = ac.createGain();
  f1.type = f2.type = 'bandpass'; f1.Q.value = 6; f2.Q.value = 9;
  osc.connect(env); env.connect(f1); env.connect(f2); f1.connect(out); f2.connect(out);
  const p = osc.frequency, a = f1.frequency, b = f2.frequency, g = env.gain;
  p.setValueAtTime(150, t0); p.linearRampToValueAtTime(165, t0 + 0.18); p.setValueAtTime(175, t0 + 0.26); p.linearRampToValueAtTime(230, t0 + 0.42); p.linearRampToValueAtTime(150, t0 + 0.8);
  a.setValueAtTime(560, t0); b.setValueAtTime(1800, t0);
  a.linearRampToValueAtTime(420, t0 + 0.2); b.linearRampToValueAtTime(1000, t0 + 0.2);       // "l"
  a.setValueAtTime(300, t0 + 0.27); b.setValueAtTime(2300, t0 + 0.27);                        // "y"
  a.linearRampToValueAtTime(700, t0 + 0.5); b.linearRampToValueAtTime(1750, t0 + 0.5);        // "eah"
  g.setValueAtTime(0, t0); g.linearRampToValueAtTime(0.9, t0 + 0.03); g.linearRampToValueAtTime(0.6, t0 + 0.2); g.linearRampToValueAtTime(0.15, t0 + 0.25);
  g.linearRampToValueAtTime(1, t0 + 0.33); g.linearRampToValueAtTime(0.8, t0 + 0.6); g.linearRampToValueAtTime(0, t0 + 0.85);
  // breathy "h"
  const n = ac.createBufferSource(), len = (ac.sampleRate * 0.08) | 0, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let k = 0; k < len; k++) d[k] = (Math.random() * 2 - 1) * (1 - k / len);
  n.buffer = buf; const nf = ac.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 1600; const ng = ac.createGain(); ng.gain.value = 0.35;
  n.connect(nf).connect(ng).connect(out);
  osc.start(t0 + 0.05); osc.stop(t0 + 0.9); n.start(t0);
}

// ------------------------------------------------------------------ setup
let fixedDensity = false, ready = false, enabled = true, density = 1, emaFrame = 16, emaLife = 0.5, adaptT = 0, lastNow = 0, lifeMs = 0;
let ped_hash_head, ped_hash_next, hashIdx;
const HASH = 4096, CELL = 4;
const stats = { setupMs: 0, heightsMs: 0, loadMs: 0 };

export async function startLife(opts) {
  o = opts; THREE = o.THREE; scene = o.scene; camera = o.camera;
  enabled = o.enabled !== false;
  const t0 = performance.now();
  await loadData();
  stats.loadMs = Math.round(performance.now() - t0);
  await frame();   // startup is sliced (a frame can draw between the steps), so it never shows up as one long freeze
  _mat4 = new THREE.Matrix4();
  group = new THREE.Group(); group.name = 'life'; group.visible = false;
  // meshes
  const uniforms = { uNight: { value: 0 } };
  const pmat = personMaterial(THREE), vmat = vehicleMaterial(THREE, uniforms);
  const VG = vehicleGeometries(THREE);
  makeMesh('ped', personGeometry(THREE), pmat, pedLook.length / 4, [['aAnim', 4], ['aLook', 4]]);
  makeMesh('pedlod', personLodGeometry(THREE), pmat, pedLook.length / 4, [['aAnim', 4], ['aLook', 4]]);
  for (const [k, th] of [['ped', 0.013], ['pedlod', 0.024]]) { M[k].hull = personHull(THREE, M[k].mesh, th); group.add(M[k].hull); }   // toon outlines
  const vAttrs = [['aPaint', 3], ['aState', 4]];
  makeMesh('sedan', VG.sedan, vmat, NV, vAttrs); makeMesh('hatch', VG.hatch, vmat, NV, vAttrs); makeMesh('suv', VG.suv, vmat, NV, vAttrs);
  makeMesh('van', VG.van, vmat, 16 + N_XCAR, vAttrs); makeMesh('bus', VG.bus, vmat, 4 + N_XCAR, vAttrs); makeMesh('cart', VG.cart, vmat, N_CART, vAttrs);
  makeMesh('scooter', VG.scooter, vmat, N_SCOOTER + N_RSCOOT + N_XCAR, vAttrs);
  ASSETS = { vmat, pmat, uniforms, bodies: vehicleGeometries(THREE, true), wheel: wheelGeometry(THREE), types: ['sedan', 'hatch', 'suv', 'van', 'bus', 'scooter', 'cart', 'scooter'], HW, LEN };
  // the Hell Yeah guy: his own one-instance toon mesh (HERO shader variant) + outline, so he is compiled with everything else
  HY.tex = heroTexture(THREE);
  HY.rec = makeMesh('hy', heroGeometry(THREE), personMaterial(THREE, HY.tex), 1, [['aAnim', 4], ['aLook', 4]]);
  HY.rec.hull = personHull(THREE, HY.rec.mesh, 0.013, true); group.add(HY.rec.hull);
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTexture(THREE), transparent: true, depthWrite: false, fog: false }));
  bubble.center.set(180 / 512, 10 / 256);       // the bubble's tail tip is the anchor: it sits just above his head, wherever he walks
  bubble.scale.set(0, 0, 1); bubble.visible = false; group.add(bubble); HY.sprite = bubble;
  M.uniforms = uniforms;
  await frame();
  // state arrays
  xwPeds = new Int16Array(nXW); xwCar = new Uint8Array(nXW); xwNear = new Uint8Array(nXW); xwWait = new Uint8Array(nXW); xwWaitPrev = new Uint8Array(nXW);
  segHead = new Int32Array(nSeg).fill(-1); segOcc = new Int16Array(nSeg);
  hpN = new Int32Array(2 * nPE + 16); hpD = new Float32Array(2 * nPE + 16); dist = new Float32Array(nPN);
  ped_hash_head = new Int32Array(HASH); ped_hash_next = new Int32Array(NPA + NWA);
  // heights
  const th = performance.now();
  stats.baked = await loadHeights();
  if (!stats.baked) { if (o.whenIndexed) await o.whenIndexed; await sampleHeights(() => {}); }   // sampling raycasts need the collision indexes
  await frame();
  stats.heightsMs = Math.round(performance.now() - th);
  const ts = performance.now();
  populate();
  stats.populateMs = Math.round(performance.now() - ts);
  scene.add(group);
  try { await o.renderer.compileAsync(group, camera, scene); } catch (e) { /* compiled on first draw */ }
  group.visible = enabled;
  ready = true;
  stats.setupMs = Math.round(performance.now() - ts);
  stats.totalMs = Math.round(performance.now() - t0);
  console.log(`[life] ready: data ${stats.loadMs} ms, heights ${stats.heightsMs} ms (${stats.baked ? 'baked' : 'sampled'}), populate ${stats.populateMs} ms, shaders ${stats.setupMs - stats.populateMs} ms (async)`);
  window.__LIFE__ = api;
  return api;
}

function populate() {
  let look = 0;
  BRANDS_LIN = BRANDS.map(lin); CART_BLUE = lin(0x1f4fa0);
  // walkers
  for (let i = 0; i < N_WALK; i++) {
    aK[i] = K_PED; aLook[i] = look; makeLook(look++);
    spawnOnGraph(i, 0); aVc[i] = 1.05 + rnd() * 0.5; aV[i] = aVc[i]; aPh[i] = rnd() * 6.28;
    aOn[i] = 1; aFade[i] = FADE;
  }
  // scooters at spots
  for (let sc = 0; sc < N_SCOOTER; sc++) {
    scBrand[sc] = rnd() < 0.08 ? 3 : (rnd() * 3) | 0;
    for (let t = 0; t < 40; t++) { const s = (rnd() * SPOTS.length) | 0; if (rnd() * 9 > SPOTS[s].pop + 1) continue; if (parkAt(sc, s)) break; }
  }
  // users
  for (let u = 0; u < N_USER; u++) {
    const i = N_WALK + u;
    aK[i] = K_USER; aLook[i] = look; makeLook(look++); pedLook[4 * aLook[i] + 3] = rnd() < 0.5 ? 1 + ((rnd() * 6) | 0) : 0;
    spawnOnGraph(i, 0); aVc[i] = 1.25 + rnd() * 0.35; aV[i] = aVc[i]; aState[i] = U_STROLL; aT[i] = rnd() * 25;
  }
  // carts
  for (let c = 0; c < N_CART; c++) {
    const i = N_WALK + N_USER + c;
    aK[i] = K_CART; aLook[i] = look; makeLook(look); look += 3; makeLook(look - 2); makeLook(look - 1);
    pedLook[4 * aLook[i]] = 0x003262; pedLook[4 * aLook[i] + 3] = 0;              // driver in a Cal-blue polo
    spawnOnGraph(i, F_CART); aVc[i] = 3.0 + rnd() * 0.5; aV[i] = 0; aPass[i] = (rnd() * 3) | 0; aState[i] = 0; aT[i] = 0;
  }
  // wanderers, by area popularity x size
  const wts = AREAS.map((a) => Math.sqrt(a.free.length) * a.pop * (a.kind === 'lawn' ? 0.6 : 1));
  const wsum = wts.reduce((p, c) => p + c, 0);
  for (let w = 0; w < NWA; w++) {
    let r = rnd() * wsum, a = 0; for (; a < AREAS.length - 1; a++) { r -= wts[a]; if (r <= 0) break; }
    if (!AREAS[a].free.length) a = 0;
    wA[w] = a; const A = AREAS[a], c = A.free[(rnd() * A.free.length) | 0];
    wX[w] = A.x0 + ((c % A.nx) + 0.5) * A.cs; wZ[w] = A.z0 + (((c / A.nx) | 0) + 0.5) * A.cs; wY[w] = A.y[c];
    wOn[w] = 1; wFade[w] = FADE;
    wLook[w] = look; makeLook(look++); wV[w] = 0.9 + rnd() * 0.5; wWait[w] = rnd() * 8; wYaw[w] = rnd() * 6.28; wTX[w] = wX[w]; wTZ[w] = wZ[w];
  }
  // statics: groups standing in plazas, people sitting on Memorial Glade
  nStatic = 0;
  for (let g = 0; g < 60 && nStatic < N_STATIC - 5; g++) {
    const lawn = AREAS.findIndex((a) => a.kind === 'lawn');
    const useLawn = lawn >= 0 && rnd() < 0.45;
    let a = useLawn ? lawn : (rnd() * AREAS.length) | 0;
    if (!useLawn && (AREAS[a].kind === 'lawn' || rnd() * 9 > AREAS[a].pop)) continue;
    const A = AREAS[a]; if (!A.free.length) continue;
    const c = A.free[(rnd() * A.free.length) | 0];
    const cx = A.x0 + ((c % A.nx) + 0.5) * A.cs, cz = A.z0 + (((c / A.nx) | 0) + 0.5) * A.cs;
    const n = 2 + ((rnd() * 3) | 0), rad = useLawn ? 0.9 : 0.55;
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * Math.PI * 2 + rnd() * 0.5, x = cx + Math.cos(ang) * rad, z = cz + Math.sin(ang) * rad;
      if (!cellFree(A, x, z)) continue;
      const s = nStatic++;
      stX[s] = x; stZ[s] = z; stY[s] = cellY(A, x, z); stYaw[s] = Math.atan2(cx - x, cz - z);
      stPose[s] = useLawn && rnd() < 0.85 ? 1 : 0; stDay[s] = useLawn ? 1 : 0;
      stLook[s] = look; makeLook(look++); stOn[s] = 1;
    }
  }
  // vehicles
  for (let i = 0; i < NV_SIM; i++) {
    let t;
    if (i >= N_CAR) t = T_SCOOT;
    else if (i < 2) t = T_BUS;
    else if (i < 12) t = T_VAN;
    else { const r = rnd(); t = r < 0.45 ? T_SEDAN : r < 0.7 ? T_HATCH : T_SUV; }
    cType[i] = t; cLen[i] = LEN[t]; cDrv[i] = 0.88 + rnd() * 0.24;
    cPaint[i] = lin(t === T_BUS ? 0xf4f4f0 : t === T_VAN ? [0xf5f5f2, 0x5a3a22, 0x23395b, 0xf5f5f2][(rnd() * 4) | 0] : t === T_SCOOT ? BRANDS[(rnd() * 4) | 0] : pick(CAR_PAINT));
    cAcc[i] = t === T_BUS ? 0 : t === T_VAN ? [3, 5, 1, 0][(rnd() * 4) | 0] : 4;
    if (t === T_SCOOT) { cLook[i] = look; makeLook(look++); }
    respawnCar(i, true);
  }
  exLookBase = look; look += N_EX;
  // the Hell Yeah guy: turquoise tee, charcoal trousers, skin 1, dark hair; scale 1.0 (heavy-set is in the shader)
  HY.look = look; makeLook(look++);
  pedLook[4 * HY.look] = 0x2fb4c0; pedLook[4 * HY.look + 1] = 0x34373d; pedLook[4 * HY.look + 2] = 1 * 16 + 0; pedLook[4 * HY.look + 3] = 0; pedScale[HY.look] = 1.0;
  if (hyBuildChain()) {
    HY.s = HY.cs[HY.cn - 1] * 0.62; HY.dir = -1; HY.next = 6 + rnd() * 8;
    HY.yaw = hyAt(HY.s) + Math.PI;
  } else HY.y = nearestPointY(HELL_YEAH.x, HELL_YEAH.z);
}

// ------------------------------------------------------------------ per-frame update
let todPed = 1, todCar = 1;
// ---- how many are out: walkers, wanderers, standing/sitting people and cars are switched on and off only where
// nobody can see it happen (out of the view, or beyond the 340 m people are drawn to). The targets follow the adaptive
// density and the time of day, recomputed every 5 s; the switching runs twice a second.
const FADE = 0.4, POPR = 340;
const aFade = new Float32Array(NPA), wFade = new Float32Array(NWA), wOn = new Uint8Array(NWA), stOn = new Uint8Array(N_STATIC), cIdle = new Uint8Array(NV);
let popT = 0, tgtT = 99, tgtWalk = N_WALK, tgtWander = N_WANDER, tgtCar = N_CAR, rrA = 0, rrW = 0, rrC = 0;
const popLog = { on: 0, off: 0, onVisible: 0, offVisible: 0 };
const seen = (x, y, z) => visible(x, y + 1, z, 3, POPR);
function placeWalkerHidden(i) {
  for (let k = 0; k < 10; k++) {
    spawnOnGraph(i, 0); aDgX[i] = aDgZ[i] = 0; aHop[i] = 0; aWait[i] = 0; aDest[i] = -1; aRub[i] = 0; aSeal[i] = 0;
    place(i); aYaw[i] = Math.atan2(_tx * aDir[i], _tz * aDir[i]);
    if (!seen(aX[i], aY[i], aZ[i])) return true;
  }
  return false;
}
function placeWandererHidden(w) {
  const A = AREAS[wA[w]];
  if (!A.free.length) return false;
  for (let k = 0; k < 10; k++) {
    const c = A.free[(rnd() * A.free.length) | 0];
    const x = A.x0 + ((c % A.nx) + 0.5) * A.cs, z = A.z0 + (((c / A.nx) | 0) + 0.5) * A.cs;
    if (seen(x, A.y[c], z)) continue;
    wX[w] = x; wZ[w] = z; wY[w] = A.y[c]; wTX[w] = x; wTZ[w] = z; wWait[w] = rnd() * 4; wHop[w] = 0;
    return true;
  }
  return false;
}
function managePopulation() {
  // walkers
  let on = 0;
  for (let i = 0; i < N_WALK; i++) on += aOn[i];
  if (on !== tgtWalk) {
    let need = Math.min(Math.abs(on - tgtWalk), 80);
    const off = on > tgtWalk;
    for (let t = 0; t < N_WALK && need > 0; t++) {
      const i = rrA = (rrA + 1) % N_WALK;
      if (off) {
        if (!aOn[i]) continue;
        if (seen(aX[i], aY[i], aZ[i])) continue;
        leaveXW(i); aOn[i] = 0; need--; popLog.off++;
      } else {
        if (aOn[i]) continue;
        if (!placeWalkerHidden(i)) continue;
        aOn[i] = 1; aFade[i] = FADE; need--; popLog.on++;
        if (seen(aX[i], aY[i], aZ[i])) popLog.onVisible++;
      }
    }
  }
  // wanderers
  on = 0;
  for (let w = 0; w < NWA; w++) on += wOn[w];
  if (on !== tgtWander) {
    let need = Math.min(Math.abs(on - tgtWander), 40);
    const off = on > tgtWander;
    for (let t = 0; t < NWA && need > 0; t++) {
      const w = rrW = (rrW + 1) % NWA;
      if (off) { if (!wOn[w] || seen(wX[w], wY[w], wZ[w])) continue; wOn[w] = 0; need--; popLog.off++; }
      else {
        if (wOn[w] || !placeWandererHidden(w)) continue;
        wOn[w] = 1; wFade[w] = FADE; need--; popLog.on++;
        if (seen(wX[w], wY[w], wZ[w])) popLog.onVisible++;
      }
    }
  }
  // standing groups and Glade sitters: all of them by day, a quarter of the plaza groups in the evening
  const day = todPed > 0.6;
  for (let q = 0; q < nStatic; q++) {
    const want = day ? 1 : (!stDay[q] && !(q & 3)) ? 1 : 0;
    if (want === stOn[q] || seen(stX[q], stY[q], stZ[q])) continue;
    stOn[q] = want; if (want) popLog.on++; else popLog.off++;
  }
  // cars (the two buses always run): switched off only out of sight; switched back on, they enter at the map edge
  on = 0;
  for (let i = 2; i < N_CAR; i++) on += cIdle[i] ? 0 : 1;
  const tc = tgtCar - 2;
  if (on !== tc) {
    let need = Math.min(Math.abs(on - tc), 20);
    const off = on > tc;
    for (let t = 0; t < N_CAR && need > 0; t++) {
      const i = 2 + (rrC = (rrC + 1) % (N_CAR - 2));
      if (off) {
        if (cIdle[i] || cSeg[i] < -1) continue;
        if (cSeg[i] >= 0) { if (visible(cX[i], cY[i] + 1, cZ[i], 6, 720)) continue; removeCar(i); }
        cIdle[i] = 1; need--;
      } else if (cIdle[i]) { cIdle[i] = 0; need--; }
    }
  }
}

function timeOfDay(h) {
  // people: busy by day, thinning in the evening, few at night; traffic a bit less so
  const day = h >= 7.5 && h <= 18.5 ? 1 : h > 18.5 ? Math.max(0.18, 1 - (h - 18.5) / 3.5 * 0.82) : h >= 6 ? 0.18 + (h - 6) / 1.5 * 0.82 : 0.18;
  todPed = day; todCar = 0.4 + 0.6 * day;
  const night = h >= 18.9 || h <= 6.1 ? 1 : h > 17.4 ? (h - 17.4) / 1.5 : h < 7.4 ? (7.4 - h) / 1.3 : 0;
  M.uniforms.uNight.value = Math.max(0, Math.min(1, night));
}

function update(dt, now) {
  if (!ready || !enabled) return;
  const t0 = performance.now();
  frameNo++;
  nowS = now * 0.001;
  // frame-time probe (whole frame, from the previous call) and adaptive density
  if (lastNow) { const f = now - lastNow; if (f < 200 && !document.hidden) emaFrame += (f - emaFrame) * 0.04; }
  lastNow = now;
  adaptT += dt;
  if (adaptT > 2) {
    adaptT = 0;
    // a slow frame lowers the crowd; all the way (30 %) only if the crowd's own cost is a real share of the frame
    const floor = emaLife > 0.6 || emaLife > emaFrame * 0.05 ? 0.3 : 0.6;
    if (fixedDensity) { /* set by hand */ }
    else if ((emaFrame > 28 || emaLife > 2.2) && density > floor) density = Math.max(floor, density - (walk ? 0.05 : 0.15));
    else if (emaFrame < 19 && emaLife < 1.3 && density < 1) density = Math.min(1, density + 0.1);
  }
  timeOfDay(o.getHour());
  camera.updateMatrixWorld(); camX = camera.position.x; camY = camera.position.y; camZ = camera.position.z;
  setFrustum();
  walk = o.isWalk();
  if (!walk) PL.mode = 0;
  else if (t0 - PL.t > 300) { PL.mode = 1; PL.x = camX; PL.z = camZ; PL.hl = PL.hw = 0.3; PL.vx = PL.vz = 0; }   // no player module: the camera walks
  plX = PL.x; plZ = PL.z; frameDt = dt;
  tgtT += dt;
  if (tgtT > 5) {
    tgtT = 0;
    tgtWalk = Math.round(N_WALK * density * todPed); tgtWander = Math.round(N_WANDER * density * todPed); tgtCar = Math.max(2, Math.round(N_CAR * density * todCar));
  }
  popT += dt;
  if (popT > 0.5) { popT = 0; managePopulation(); }
  stepVehicles(dt);
  xwWaitPrev.set(xwWait); xwWait.fill(0);
  buildHash();
  stepRubSlots();
  stepPathAgents(dt);
  stepWanderers(dt);
  if (corrOn) correctGround(dt);
  if (AUDIT.on) auditSeals();
  if (PL.mode === 2) dodgePass(dt);
  stepEx(dt);
  stepParked();
  stepHellYeah(dt);
  render();
  lifeMs = performance.now() - t0;
  emaLife += (lifeMs - emaLife) * 0.05;
}

// ---- vehicles
function stepVehicles(dt) {
  xwCar.fill(0); xwNear.fill(0);
  buildObstacles();
  for (let i = 0; i < NV_SIM; i++) {
    if (cIdle[i]) continue;
    let seg = cSeg[i];
    if (seg < 0) { if (seg === -1 && rnd() < 0.05) respawnCar(i, false); continue; }
    const len = cLen[i], half = len * 0.5, scoot = cType[i] === T_SCOOT;
    let s = cS[i], v = cV[i];
    const segLen = S_LEN[seg];
    let v0 = S_V[seg] * cDrv[i];
    if (scoot) v0 = Math.min(v0, 6.5);
    if (cType[i] === T_BUS) v0 = Math.min(v0, 10);
    const nx = cNext[i];
    const toEnd = segLen - s;
    // slow for the next connector's curve
    if (nx >= 0 && toEnd < 35) { const vn = S_V[nx] * cDrv[i]; if (vn < v0) v0 = Math.min(v0, Math.sqrt(vn * vn + 2 * 1.8 * Math.max(0, toEnd - half))); }
    // leader: own segment, then the next one or two
    let gap = 1e9, lv = 0;
    for (let j = segHead[seg]; j >= 0; j = cLink[j]) {
      if (j === i || (!scoot && cType[j] === T_SCOOT)) continue;
      const d = cS[j] - s;
      if (d > 0 && d - (cLen[j] * 0.5 + half) < gap) { gap = d - (cLen[j] * 0.5 + half); lv = cV[j]; }
    }
    if (gap > 1e8 && nx >= 0) {
      let base = toEnd, sg = nx;
      for (let hop = 0; hop < 2 && gap > 1e8 && sg >= 0; hop++) {
        for (let j = segHead[sg]; j >= 0; j = cLink[j]) {
          if (j === i || (!scoot && cType[j] === T_SCOOT)) continue;
          const d = base + cS[j];
          if (d - (cLen[j] * 0.5 + half) < gap) { gap = d - (cLen[j] * 0.5 + half); lv = cV[j]; }
        }
        base += S_LEN[sg]; sg = (S_F[sg] & SF_CONN) ? NXT[NXT_ST[sg]] : (sg === nx ? -1 : cNext[i]);
        if (base > 80) break;
      }
    }
    // stops: junction control, crosswalks, the player, bus stops
    let stopD = 1e9;
    const lane = !(S_F[seg] & SF_CONN);
    if (lane && nx >= 0) {
      const dEnd = toEnd - half - 0.3;
      if (dEnd < 45) {
        let must = false;
        if (S_F[seg] & SF_SIG) {
          const g = sigGreen(S_NODE[seg], S_PH[seg]);
          if (g === 2 || (g === 1 && dEnd > v * v / 6 + 1)) must = true;
        }
        if (!must && (S_F[seg] & SF_STOP) && !cStopDone[i]) {
          must = true;
          if (v < 0.4 && dEnd < 2.5) { cWait[i] += dt; if (cWait[i] > 1.1) { cStopDone[i] = 1; must = false; } }
        }
        if (!must && cClaim[i] !== nx && dEnd < Math.max(7, v * v / (2 * 2.2) + 4)) {
          // the connector is free if no conflicting connector is occupied or claimed, and the exit lane has room
          for (let j = CF_ST[nx]; j < CF_ST[nx + 1]; j++) if (segOcc[CF[j]] > 0) { must = true; break; }
          if (!must) {
            const out = NXT[NXT_ST[nx]];
            for (let j = segHead[out]; j >= 0; j = cLink[j]) if (cS[j] - cLen[j] * 0.5 < len + 1.5 && cType[j] !== T_SCOOT) { must = true; break; }
          }
          if (!must) { cClaim[i] = nx; segOcc[nx]++; }
        }
        if (must) stopD = Math.min(stopD, Math.max(0, dEnd));
      }
    }
    // crosswalks on this segment and the next
    for (let pass = 0; pass < 2; pass++) {
      const sg = pass === 0 ? seg : nx;
      if (sg < 0) break;
      const base = pass === 0 ? -s : toEnd;
      for (let j = SEGX_ST[sg]; j < SEGX_ST[sg + 1]; j++) {
        const d = SEGX_S[j] + base, k = SEGX_K[j];
        if (d < -half - 1.2) continue;
        if (d > 45) break;
        if (d < half + 1.2) xwCar[k] = 1;
        else if (v > 1 && d - half < Math.max(9, v * 2.4)) xwNear[k] = 1;
        if ((xwPeds[k] > 0 || xwWaitPrev[k]) && d > half + 0.5) {
          const sd = d - half - 2.2;
          if (xwPeds[k] > 0 || sd > v * v / (2 * 3.5)) stopD = Math.min(stopD, Math.max(0, sd));
        }
      }
    }
    if (PL.mode === 1) {
      const dx = plX - cX[i], dz = plZ - cZ[i], fx = Math.sin(cYaw[i]), fz = Math.cos(cYaw[i]);
      const ahead = dx * fx + dz * fz;
      if (ahead > 0 && ahead < 30 && Math.abs(dx * fz - dz * fx) < (scoot ? 1.0 : 1.9)) stopD = Math.min(stopD, Math.max(0, ahead - half - 2.5));
    }
    // the player's vehicle and the cars the player parked: queue behind them like behind a leader, and yield when one
    // is about to cut into the lane ahead (its position 0.8 s from now)
    if (obsN) {
      const fx = Math.sin(cYaw[i]), fz = Math.cos(cYaw[i]), myHw = HW[cType[i]] + 0.3;
      for (let q = 0; q < obsN; q++) {
        const dx = obsX[q] - cX[i], dz = obsZ[q] - cZ[i];
        if (dx * dx + dz * dz > 1600) continue;
        const cr = obsFX[q] * fx + obsFZ[q] * fz, sr = obsFX[q] * fz - obsFZ[q] * fx;
        const extA = obsHL[q] * Math.abs(cr) + obsHW[q] * Math.abs(sr), extL = obsHL[q] * Math.abs(sr) + obsHW[q] * Math.abs(cr);
        const ahead = dx * fx + dz * fz, lat = dx * fz - dz * fx;
        if (ahead > 0 && ahead < 40 && Math.abs(lat) < extL + myHw) {
          const g = ahead - half - extA;
          if (g < gap) { gap = g; lv = Math.max(0, obsVX[q] * fx + obsVZ[q] * fz); }
          continue;
        }
        const px = dx + obsVX[q] * 0.8, pz = dz + obsVZ[q] * 0.8, ap = px * fx + pz * fz, lp = px * fz - pz * fx;
        if (ap > 0 && ap < 30 && Math.abs(lp) < extL + myHw) stopD = Math.min(stopD, Math.max(0, Math.min(ahead, ap) - half - extA - 2.0));
      }
    }
    if (cHold[i]) stopD = Math.min(stopD, v * v / 12 + 0.06);          // the player is taking this car: pull up
    if (cType[i] === T_BUS && lane) {
      for (let j = BSTOPS_ST[seg]; j < BSTOPS_ST[seg + 1]; j++) {
        const d = BSTOPS_S[j] - s;
        if (d > -1 && d < 40 && cBus[i] <= 0) { stopD = Math.min(stopD, Math.max(0, d)); if (d < 1 && v < 0.3) cBus[i] = 9; }
      }
      if (cBus[i] > 0) { cBus[i] -= dt; if (cBus[i] > 0) stopD = 0; else cBus[i] = -12; }
      else if (cBus[i] < 0) cBus[i] = Math.min(0, cBus[i] + dt);
    }
    // IDM
    v0 = Math.max(0.1, v0);
    const r4 = (v / v0) * (v / v0); let acc = A_MAX * (1 - r4 * r4);
    if (gap < 1e8) { const ss = S0 + Math.max(0, v * TH + v * (v - lv) / (2 * Math.sqrt(A_MAX * B_COMF))); const g = Math.max(0.2, gap); acc -= A_MAX * (ss / g) * (ss / g); }
    if (stopD < 1e8) { const ss = 0.4 + Math.max(0, v * 0.6 + v * v / (2 * Math.sqrt(A_MAX * B_COMF))); const g = Math.max(0.1, stopD); const a2 = A_MAX * (1 - r4 * r4) - A_MAX * (ss / g) * (ss / g); if (a2 < acc) acc = a2; }
    if (acc < -8) acc = -8;
    cBrake[i] = acc < -0.6 || v < 0.15 ? 1 : 0;
    v += acc * dt; if (v < 0) v = 0;
    if (stopD < 0.05 && v > 0) v = Math.min(v, stopD / Math.max(dt, 1e-3));
    if (gap < 0.3) v = Math.min(v, lv);
    s += v * dt;
    // stuck (a gridlock somewhere): after 45 s out of sight, start again elsewhere
    if (v < 0.2) { cStuck[i] += dt; if (cStuck[i] > 45 && !visible(cX[i], cY[i] + 1, cZ[i], 6, 250)) { respawnCar(i, false); continue; } } else cStuck[i] = 0;
    // advance through segments
    while (s > S_LEN[seg]) {
      s -= S_LEN[seg];
      const nxt = cNext[i];
      if (nxt < 0) { respawnCar(i, false); seg = -1; break; }
      segRemove(i, seg);
      if (S_F[seg] & SF_CONN) segOcc[seg]--;
      if (!(S_F[nxt] & SF_CONN)) { /* lane */ } else if (cClaim[i] === nxt) cClaim[i] = -1; else segOcc[nxt]++;
      seg = nxt; segAdd(i, seg); cSeg[i] = seg; cK[i] = 0; cStopDone[i] = 0; cWait[i] = 0;
      cNext[i] = chooseNext(i, seg);
    }
    if (seg < 0) continue;
    cS[i] = s; cV[i] = v;
    const k = locate(S_P0[seg], S_NP[seg], s, cK[i]); cK[i] = k;
    let x = _x, z = _z;
    if (scoot) {
      const off = Math.min(1.25, Math.max(0, S_CLR[seg] - 0.25)); cOff[i] += (off - cOff[i]) * Math.min(1, dt * 2);
      x += -_tz * cOff[i]; z += _tx * cOff[i];
    }
    cX[i] = x; cZ[i] = z; cY[i] = _y;
    const ty = Math.atan2(_tx, _tz);
    cYaw[i] += wrapA(ty - cYaw[i]) * Math.min(1, dt * (scoot ? 6 : 9));
    cPitch[i] += (-Math.atan(_sl) - cPitch[i]) * Math.min(1, dt * 6);
  }
}

// ---- spatial hash of walkers (for carts, scooter riders, the Hell Yeah guy)
function hkey(x, z) { return ((Math.floor(x / CELL) * 73856093) ^ (Math.floor(z / CELL) * 19349663)) & (HASH - 1); }
function buildHash() {
  ped_hash_head.fill(-1);
  for (let i = 0; i < NPA; i++) {
    if (!aOn[i] || aK[i] === K_CART) continue;
    const h = hkey(aX[i], aZ[i]); ped_hash_next[i] = ped_hash_head[h]; ped_hash_head[h] = i;
  }
  for (let w = 0; w < NWA; w++) {
    if (!wOn[w]) continue;
    const id = NPA + w, h = hkey(wX[w], wZ[w]); ped_hash_next[id] = ped_hash_head[h]; ped_hash_head[h] = id;
  }
}
// nearest walker within r of (x, z) that is roughly ahead along (fx, fz); returns distance ahead or 1e9, lateral in _qLat
let _qLat = 0;
function walkerAhead(self, x, z, fx, fz, r, halfW) {
  let best = 1e9;
  const c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL), d0 = Math.floor((z - r) / CELL), d1 = Math.floor((z + r) / CELL);
  for (let ci = c0; ci <= c1; ci++) for (let di = d0; di <= d1; di++) {
    const h = ((ci * 73856093) ^ (di * 19349663)) & (HASH - 1);
    for (let j = ped_hash_head[h]; j >= 0; j = ped_hash_next[j]) {
      if (j === self) continue;
      const px = j < NPA ? aX[j] : wX[j - NPA], pz = j < NPA ? aZ[j] : wZ[j - NPA];
      const dx = px - x, dz = pz - z, ah = dx * fx + dz * fz;
      if (ah <= 0 || ah > r) continue;
      const lat = dx * fz - dz * fx;
      if (Math.abs(lat) < halfW && ah < best) { best = ah; _qLat = lat; }
    }
  }
  return best;
}

// ---- two campus superstitions (landmarks/superstitions): nobody steps on the three seals round Memorial Glade, and now
// and then someone rubs the 4.0 ball on the Mitchell Monument for luck.
// Seals: a walker whose position comes within the bulge of a seal is moved sideways, onto the grass, so that the disc plus
// 0.3 m plus a foot's reach (0.4 m) stays clear. The shift is a pure function of position and (smoothed) heading, so it is
// continuous: the bulge is 1.25 x the clearance high, 2.4 x as long, with zero slope at its ends (h = H q^1.5) and lies
// outside the disc everywhere. The side (left or right of the seal) is chosen when the walker comes within range and held.
const N_SEAL = SEALS.length, SEAL_RC = SEAL_R + 0.7, SEAL_A = SEAL_RC * 2.4, SEAL_RANGE = SEAL_A + 2;
const SEAL_X = Float32Array.from(SEALS, (p) => p[0]), SEAL_Z = Float32Array.from(SEALS, (p) => p[1]);
const aSeal = new Int8Array(NPA), wSeal = new Int8Array(NWA);
let _sox = 0, _soz = 0, sealsOn = true;
function sealPush(x, z, ang, side, idx) {
  _sox = 0; _soz = 0;
  if (!sealsOn) return;
  let near = false;
  for (let s = 0; s < N_SEAL; s++) {
    const dx = x - SEAL_X[s], dz = z - SEAL_Z[s];
    if (dx > SEAL_RANGE || dx < -SEAL_RANGE || dz > SEAL_RANGE || dz < -SEAL_RANGE) continue;
    near = true;
    const tx = Math.sin(ang), tz = Math.cos(ang), a = dx * tx + dz * tz, l = dx * tz - dz * tx;     // along the heading, and left/right (n = (tz, -tx))
    if (side[idx] === 0) side[idx] = Math.abs(l) > 0.02 ? (l > 0 ? 1 : -1) : (idx & 1 ? 1 : -1);
    if (a > -SEAL_A && a < SEAL_A) {
      const q = 1 - (a * a) / (SEAL_A * SEAL_A), need = SEAL_RC * 1.25 * q * Math.sqrt(q) - side[idx] * l;
      if (need > 0) { _sox = need * side[idx] * tz; _soz = -need * side[idx] * tx; }
    }
    break;
  }
  if (!near) side[idx] = 0;
}
// Ball: about 1 in 8 of the walkers who come within 12 m of the monument go to it, stand at one of three places on its
// east, west and north faces (one person each, so at most 3 at once), rub the ball with both hands for 2-4 s (pose 5), and
// walk back to where they left their route. 1 = going there, 2 = rubbing, 3 = coming back.
const RUB_R2 = 12 * 12, N_SLOT = BALL_SLOTS.length;
const SLOT_X = Float32Array.from(BALL_SLOTS, (p) => p[0]), SLOT_Z = Float32Array.from(BALL_SLOTS, (p) => p[1]);
const aRub = new Uint8Array(NPA), aRubT = new Float32Array(NPA), aRubCd = new Float32Array(NPA), aRubSlot = new Int8Array(NPA);
const aRubX = new Float32Array(NPA), aRubZ = new Float32Array(NPA), aRubY = new Float32Array(NPA), aRubD = new Float32Array(NPA);
const slotOwner = new Int32Array(N_SLOT).fill(-1);
let rubChance = 0.125, rubHold = 1, ballY = NaN;
const rubStats = { started: 0, done: 0, max: 0 };
function stepRubSlots() {          // free a place whose person is gone (switched off) or finished
  for (let s = 0; s < N_SLOT; s++) { const w = slotOwner[s]; if (w >= 0 && (!aOn[w] || !aRub[w])) { aRub[w] = 0; slotOwner[s] = -1; } }
}
function rubConsider(i) {
  aRubCd[i] = nowS + 90;                                     // one decision per pass
  if (rnd() >= rubChance) return;
  let s = -1; for (let q = 0; q < N_SLOT; q++) if (slotOwner[q] < 0) { s = q; break; }
  if (s < 0) return;
  if (ballY !== ballY) { try { ballY = o.groundY(BALL.x, BALL.z); } catch (e) { ballY = aY[i]; } if (!(ballY > -1e3)) ballY = aY[i]; }
  slotOwner[s] = i; aRub[i] = 1; aRubSlot[i] = s; aRubX[i] = aX[i]; aRubZ[i] = aZ[i]; aRubY[i] = aY[i];
  aRubD[i] = Math.max(0.5, Math.hypot(SLOT_X[s] - aX[i], SLOT_Z[s] - aZ[i])); aV[i] = 0; rubStats.started++;
}
function stepRub(i, dt) {
  const st = aRub[i], s = aRubSlot[i];
  if (st === 2) {
    aAmp[i] += (0 - aAmp[i]) * Math.min(1, dt * 8); aPh[i] += dt * 3.1;
    aYaw[i] = dampAng(aYaw[i], aYawV, i, Math.atan2(BALL.x - aX[i], BALL.z - aZ[i]), 7, dt);
    aRubT[i] -= dt;
    if (aRubT[i] <= 0) aRub[i] = 3;
    return;
  }
  const tx = st === 1 ? SLOT_X[s] : aRubX[i], tz = st === 1 ? SLOT_Z[s] : aRubZ[i];
  const dx = tx - aX[i], dz = tz - aZ[i];
  let d = Math.hypot(dx, dz), mv = 0;
  if (d > 0.04) {
    mv = Math.min(d, Math.min(1.35, 0.35 + d * 1.6) * dt);
    aX[i] += dx / d * mv; aZ[i] += dz / d * mv; d -= mv;
    aYaw[i] = dampAng(aYaw[i], aYawV, i, Math.atan2(dx, dz), 7, dt);
  }
  const f = 1 - Math.min(1, d / aRubD[i]);                   // along the line from the route to the ball
  aY[i] = aRubY[i] + (ballY - aRubY[i]) * (st === 1 ? f : 1 - f);
  if (d <= 0.04) {
    if (st === 1) { aRub[i] = 2; aRubT[i] = (2 + rnd() * 2) * rubHold; let n = 0; for (let q = 0; q < N_SLOT; q++) if (slotOwner[q] >= 0) n++; if (n > rubStats.max) rubStats.max = n; }
    else { aRub[i] = 0; slotOwner[s] = -1; rubStats.done++; aY[i] = aRubY[i]; }
  }
  aAmp[i] += ((mv > 0.15 * dt ? Math.min(1, mv / Math.max(dt, 1e-4) / 1.3) : 0) - aAmp[i]) * Math.min(1, dt * 6);
  aPh[i] += Math.min(mv, 3 * dt) / 0.72 * Math.PI;
  aPX[i] = aX[i]; aPZ[i] = aZ[i];
}
const AUDIT = { on: false, samples: 0, inside: 0, near: 0, close: 0, minD: 1e9 };
function auditSeals() {
  const chk = (x, z) => {
    for (let s = 0; s < N_SEAL; s++) {
      const d = Math.hypot(x - SEAL_X[s], z - SEAL_Z[s]);
      if (d < SEAL_RANGE + 2) AUDIT.close++;
      if (d < AUDIT.minD) AUDIT.minD = d;
      if (d < SEAL_R + 0.3) AUDIT.inside++;
      if (d < SEAL_RC - 0.02) AUDIT.near++;
    }
    AUDIT.samples++;
  };
  for (let i = 0; i < NPA; i++) if (aOn[i] && aK[i] !== K_CART) chk(aX[i], aZ[i]);
  for (let w = 0; w < NWA; w++) if (wOn[w]) { sealPush(wX[w], wZ[w], wYaw[w], wSeal, w); chk(wX[w] + _sox, wZ[w] + _soz); }
}

// ---- walkers, users, carts
function stepPathAgents(dt) {
  for (let i = 0; i < NPA; i++) {
    const k = aK[i];
    if (k === K_PED) { if (!aOn[i]) continue; }
    else aOn[i] = 1;
    if (k === K_CART && aState[i] >= 2) continue;          // held or parked by the player
    // level of detail: far agents step every 4th frame with 4 x dt
    const dx0 = aX[i] - camX, dz0 = aZ[i] - camZ, far = dx0 * dx0 + dz0 * dz0 > 160 * 160;
    if (far && ((i + frameNo) & 3) !== 0 && k !== K_USER) continue;
    const ddt = far && k !== K_USER ? dt * 4 : dt;
    if (k === K_PED) {
      if (aRub[i]) { stepRub(i, ddt); continue; }
      const bx = aX[i] - BALL.x, bz = aZ[i] - BALL.z;
      if (bx * bx + bz * bz < RUB_R2 && nowS > aRubCd[i]) rubConsider(i);
    }
    stepAgent(i, ddt);
  }
}
function stepAgent(i, dt) {
  const k = aK[i];
  let e = aE[i], d = aDir[i];
  // user state machine (non-moving phases)
  if (k === K_USER) {
    if (aState[i] === U_PICK || aState[i] === U_PARK) {
      aT[i] -= dt; aAmp[i] = 0;
      if (aT[i] <= 0) {
        if (aState[i] === U_PICK) {
          const sc = aSc[i]; unpark(sc); scState[sc] = 1; scUser[sc] = i; scRoll[sc] = 0;
          const dst = pickDestSpot(i, aTgt[i]);
          if (dst < 0) { scRes[sc] = -1; parkAt(sc, aTgt[i]); aSc[i] = -1; aState[i] = U_STROLL; aT[i] = 20; }
          else { aTgt[i] = dst; aState[i] = U_RIDE; aDest[i] = E_A[SPOTS[dst].edge]; aMask[i] = F_SCOOT; pickLateral(i); }
        } else { aState[i] = U_STROLL; aT[i] = 15 + rnd() * 45; aDest[i] = -1; aMask[i] = 0; }
      }
      return;
    }
    if (aState[i] === U_STROLL) { aT[i] -= dt; if (aT[i] <= 0 && !planTrip(i)) aT[i] = 10; }
  }
  if (k === K_CART && aState[i] === 1) {           // stopped at a building entrance
    aT[i] -= dt; aV[i] = 0;
    if (aT[i] <= 0) { aState[i] = 0; aPass[i] = (rnd() * 3) | 0; aDest[i] = -1; }
    else { place(i, dt); return; }
  }
  if (k === K_CART && aDest[i] < 0) {
    const c = CSTOPS[(rnd() * CSTOPS.length) | 0];
    aDest[i] = E_A[c.edge]; aTgt[i] = c.edge; aMask[i] = F_CART;
  }
  const riding = k === K_USER && aState[i] === U_RIDE;
  // target speed
  let vt = k === K_CART ? aVc[i] : riding ? 4.6 : aVc[i];
  if (E_F[e] & F_STEPS) vt *= 0.6;
  let hold = false;
  // carts and riders: watch the walkers ahead (riders weave, carts wait)
  if (k === K_CART || riding) {
    const fx = _txOf(i), fz = _tzOf(i);
    const ah = walkerAhead(i, aX[i], aZ[i], fx, fz, k === K_CART ? 6 : 4, k === K_CART ? 1.3 : 0.7);
    if (ah < 1e8) {
      if (riding) {
        const rl = edgeSide(e, d, true), ll = edgeSide(e, d, false);
        aUT[i] = _qLat > 0 ? Math.max(-ll, aU[i] - 1.0) : Math.min(rl, aU[i] + 1.0);
        if (ah < 2.0) vt = Math.min(vt, 1.2);
      } else { vt = ah < 2.2 ? 0 : Math.min(vt, 1.0); }
    }
  }
  // the player (on foot: step around; in a vehicle: carts wait, everyone else dodges in dodgePass)
  if (PL.mode) {
    const dx = plX - aX[i], dz = plZ - aZ[i];
    if (dx * dx + dz * dz < (PL.mode === 2 ? 144 : 36)) {
      const fx = _txOf(i), fz = _tzOf(i), ah = dx * fx + dz * fz, lat = dx * fz - dz * fx;
      if (k === K_CART) { if (ah > 0 && Math.abs(lat) < 1.6 + PL.hw && ah < 5 + PL.hl) vt = 0; }
      else if (PL.mode === 1 && ah > 0 && Math.abs(lat) < 0.9) {
        const rl = edgeSide(e, d, true), ll = edgeSide(e, d, false);
        const pu = aU[i] - lat, up = Math.abs(lat) > 0.12 ? lat > 0 : aUT[i] >= pu;     // the player's offset; which side
        aUT[i] = up ? Math.min(rl + 0.6, pu + 0.9) : Math.max(-ll - 0.6, pu - 0.9);
        if (ah < 1.1) vt = 0;
      }
    }
  }
  if (aHold[i] || aHop[i] > 0) vt = 0;
  if (aHop[i] > 0) aHop[i] -= dt;
  if (aDgX[i] !== 0 || aDgZ[i] !== 0) {             // walk back to the path after a dodge
    const m = Math.hypot(aDgX[i], aDgZ[i]), r = m > 0.5 * dt ? (m - 0.5 * dt) / m : 0;
    aDgX[i] *= r; aDgZ[i] *= r;
  }
  // accelerate
  const v = aV[i] + Math.max(-4 * dt, Math.min((k === K_CART ? 1.2 : riding ? 1.5 : 2.5) * dt, vt - aV[i]));
  aV[i] = v;
  let s = aS[i], sn = s + d * v * dt;
  // crosswalks
  if (aXW[i] < 0) {
    for (let j = EDGX_ST[e]; j < EDGX_ST[e + 1]; j++) {
      const q = EDGX_K[j], s0 = XW_S0[q], s1 = XW_S1[q];
      const inside = sn >= s0 && sn <= s1, was = s > s0 + 0.01 && s < s1 - 0.01;
      if ((inside && !was) || (d > 0 ? s < s0 && sn > s1 : s > s1 && sn < s0)) {
        if (xwBlocked(q)) {
          sn = d > 0 ? Math.max(0, s0 - 0.05) : Math.min(E_LEN[e], s1 + 0.05); hold = true;
          aWait[i] += dt; if (aWait[i] > 2.5) xwWait[q] = 1;
          if (aWait[i] > 40) { xwPeds[q]++; aXW[i] = q; aWait[i] = 0; hold = false; sn = s + d * v * dt; }   // give up waiting, go
        } else { xwPeds[q]++; aXW[i] = q; aWait[i] = 0; }
        break;
      } else if (inside && was) { xwPeds[q]++; aXW[i] = q; break; }
    }
  } else {
    const q = aXW[i];
    if (d > 0 ? sn > XW_S1[q] : sn < XW_S0[q]) leaveXW(i);
  }
  if (hold) aV[i] = 0; else aWait[i] = 0;
  // edge end: next edge
  const L = E_LEN[e];
  if (sn > L || sn < 0) {
    const over = sn > L ? sn - L : -sn;
    const node = sn > L ? E_B[e] : E_A[e];
    leaveXW(i);
    let code = -1;
    if (aDest[i] >= 0 && (k !== K_USER || aState[i] !== U_STROLL)) {
      if (node === aDest[i]) {
        // arrived at the destination node: users walk along the spot's edge to the spot, carts stop
        if (k === K_CART) {
          code = edgeCodeFrom(aTgt[i], node);
          aState[i] = 1; aT[i] = 7 + rnd() * 8; aDest[i] = -1;
        } else {
          code = edgeCodeFrom(SPOTS[aTgt[i]].edge, node);
          aDest[i] = -2;          // on the spot's edge: stop at s
        }
      } else {
        const f = field(aDest[i], aMask[i]);
        code = f[node];
        if (code < 0) {            // unreachable from here (a separate patch of walks): give up this trip
          if (k === K_CART) aDest[i] = -1;
          else if (aState[i] === U_TO_SCOOT) { if (aSc[i] >= 0) scRes[aSc[i]] = -1; aSc[i] = -1; aState[i] = U_STROLL; aT[i] = 20; aDest[i] = -1; }
          else if (aState[i] === U_RIDE) { const nd = pickDestSpot(i, aTgt[i]); if (nd >= 0) { aTgt[i] = nd; aDest[i] = E_A[SPOTS[nd].edge]; } }
        }
      }
    }
    if (code < 0) code = randomNext(i, node);
    enterEdge(i, code, node);
    e = aE[i]; d = aDir[i];
    sn = d > 0 ? Math.min(over, E_LEN[e]) : Math.max(0, E_LEN[e] - over);
    aKc[i] = d > 0 ? 0 : E_NP[e] - 2;
  }
  aS[i] = sn;
  // users: reached the scooter / the destination spot along the spot edge
  if (k === K_USER && aDest[i] === -2) {
    const S = SPOTS[aTgt[i]];
    if (e === S.edge && Math.abs(sn - S.s) < 0.8) {
      aUT[i] = S.lat * d;
      if (aState[i] === U_TO_SCOOT) { aState[i] = U_PICK; aT[i] = 1.2; aV[i] = 0; aDest[i] = -1; }
      else if (aState[i] === U_RIDE) {
        const sc = aSc[i];
        if (!parkAt(sc, aTgt[i])) { let ok = false; for (let t = 0; t < 10 && !ok; t++) ok = parkAt(sc, (rnd() * SPOTS.length) | 0); if (!ok) { scState[sc] = 0; scUser[sc] = -1; } }
        aSc[i] = -1; aState[i] = U_PARK; aT[i] = 0.9; aV[i] = 0; aDest[i] = -1;
      }
    } else if (e !== S.edge) aDest[i] = E_A[S.edge];
  }
  // lateral
  const rl = edgeSide(e, d, true), ll = edgeSide(e, d, false);
  let ut = aUT[i]; if (ut > rl + 0.6) ut = rl; if (ut < -ll - 0.6) ut = -ll;
  const du = (ut - aU[i]) * (1 - Math.exp(-dt * 3)), ur = (riding ? 1.2 : 0.6) * dt;
  aU[i] += du > ur ? ur : du < -ur ? -ur : du;
  if (aU[i] > rl + 0.7) aU[i] = rl + 0.7; if (aU[i] < -ll - 0.7) aU[i] = -ll - 0.7;
  place(i, dt);
  // animation: stride and phase from the distance actually covered (along, sideways and back from a dodge), so the
  // feet never slide
  if (k !== K_CART) {
    const mv = Math.min(_mv, 3 * dt), vm = mv / Math.max(dt, 1e-4);
    aAmp[i] += ((vm > 0.15 && !riding ? Math.min(1, vm / 1.3) : 0) - aAmp[i]) * Math.min(1, dt * 6);
    aPh[i] += mv / 0.72 * Math.PI;
  }
}
function edgeCodeFrom(e, node) { return e * 2 + (E_A[e] === node ? 0 : 1); }
function _txOf(i) { return Math.sin(aYaw[i]); }     // travel direction (the yaw already faces it)
function _tzOf(i) { return Math.cos(aYaw[i]); }
// critically damped approach of angle a (velocity V[i]) to target at angular frequency w: exact for any dt, no overshoot
function dampAng(a, V, i, target, w, dt) {
  const y = wrapA(a - target), e = Math.exp(-w * dt), t = (V[i] + w * y) * dt;
  V[i] = (V[i] - w * t) * e;
  return wrapA(target + (y + t) * e);
}
let _mv = 0;      // distance the agent moved in the last place(i, dt)
function place(i, dt = 0) {
  const e = aE[i], d = aDir[i];
  const k = locate(E_P0[e], E_NP[e], aS[i], aKc[i]); aKc[i] = k;
  // the path tangent is already the travel direction once multiplied by d; local +z faces it
  const tx = _tx * d, tz = _tz * d, ty = Math.atan2(tx, tz);
  // The side offset hangs from a smoothed tangent: at a corner of the path's polyline the offset swings round instead
  // of throwing the person sideways (the old cause of the jitter: 0.8 m off the centre line, a 30 deg corner = 0.4 m
  // jump in one frame). The heading turns towards the actual motion, critically damped (no frame-to-frame flips).
  if (dt > 0) aTn[i] = dampAng(aTn[i], aTnV, i, ty, 9, dt); else { aTn[i] = ty; aTnV[i] = 0; }
  const sx = Math.sin(aTn[i]), sz = Math.cos(aTn[i]);
  aX[i] = _x - sz * aU[i] + aDgX[i]; aZ[i] = _z + sx * aU[i] + aDgZ[i]; aY[i] = _y;
  sealPush(aX[i], aZ[i], aTn[i], aSeal, i); aX[i] += _sox; aZ[i] += _soz;       // never step on a seal
  if (dt > 0) {
    const mx = aX[i] - aPX[i], mz = aZ[i] - aPZ[i];
    _mv = Math.hypot(mx, mz);
    aYaw[i] = dampAng(aYaw[i], aYawV, i, _mv > 0.2 * dt ? Math.atan2(mx, mz) : aTn[i], 7, dt);
  } else { _mv = 0; aYaw[i] = ty; aYawV[i] = 0; }
  aPX[i] = aX[i]; aPZ[i] = aZ[i];
}

// ---- wanderers
function stepWanderers(dt) {
  for (let w = 0; w < NWA; w++) {
    if (!wOn[w]) continue;
    const dx0 = wX[w] - camX, dz0 = wZ[w] - camZ, far = dx0 * dx0 + dz0 * dz0 > 160 * 160;
    if (far && ((w + frameNo) & 3) !== 0) continue;
    const ddt = far ? dt * 4 : dt;
    if (wHop[w] > 0) { wHop[w] -= ddt; continue; }
    if (wWait[w] > 0) { wWait[w] -= ddt; wAmp[w] += (0 - wAmp[w]) * Math.min(1, ddt * 5); if (wWait[w] <= 0) wanderTarget(w); continue; }
    let dx = wTX[w] - wX[w], dz = wTZ[w] - wZ[w];
    const L = Math.hypot(dx, dz);
    if (L < 0.3) { wWait[w] = rnd() < 0.5 ? rnd() * 3 : 3 + rnd() * 12; continue; }
    let v = wV[w];
    if (PL.mode === 1) {
      const px = plX - wX[w], pz = plZ - wZ[w];
      if (px * px + pz * pz < 2.2) { v = 0; wWait[w] = 0.6; wanderTarget(w); }
    }
    const st = Math.min(L, v * ddt);
    dx /= L; dz /= L;
    wX[w] += dx * st; wZ[w] += dz * st;
    wYaw[w] += wrapA(Math.atan2(dx, dz) - wYaw[w]) * Math.min(1, ddt * 6);
    wY[w] += (cellY(AREAS[wA[w]], wX[w], wZ[w]) - wY[w]) * Math.min(1, ddt * 5);
    wAmp[w] += (Math.min(1, v / 1.3) - wAmp[w]) * Math.min(1, ddt * 6);
    wPh[w] += v * ddt / 0.72 * Math.PI;
  }
}

// ---- the Hell Yeah guy: fist pumps and a bubble when someone walks by
function stepHellYeah(dt) {
  HY.cool -= dt; HY.audioCool -= dt;
  if (HY.cn) {      // strolling along Telegraph, with stops (standing or sitting); halts while he shouts
    const d = Math.min(dt, 0.1), tot = HY.cs[HY.cn - 1];
    let want = 0.95;
    if (HY.shout > 0) want = 0;
    else if (HY.stop > 0) { HY.stop -= d; want = 0; }
    else if ((HY.next -= d) <= 0) { HY.stop = 4 + rnd() * 6; HY.sit = rnd() < 0.4 ? 1 : 0; HY.next = 14 + rnd() * 22; want = 0; }
    HY.v += (want - HY.v) * Math.min(1, d * 3);
    if (HY.v > 0.02) {
      HY.s += HY.dir * HY.v * d;
      if (HY.s >= tot || HY.s <= 0) { HY.s = HY.s <= 0 ? 0 : tot; HY.dir = -HY.dir; HY.stop = 3 + rnd() * 4; HY.sit = 0; }   // the end of the map: turn round
    }
    const hd = hyAt(HY.s);
    if (HY.v > 0.05) HY.yaw += wrapA((HY.dir > 0 ? hd : hd + Math.PI) - HY.yaw) * Math.min(1, d * 6);
    HY.amp += (Math.min(1, HY.v / 1.3) - HY.amp) * Math.min(1, d * 6);
    HY.ph += HY.v * d / 0.72 * Math.PI;
  }
  const hx = HY.x, hz = HY.z;
  if (HY.shout <= 0 && HY.cool <= 0) {
    let near = false;
    const dpx = plX - hx, dpz = plZ - hz;
    if (walk && dpx * dpx + dpz * dpz < 30) near = true;
    if (!near) {
      const c0 = Math.floor((hx - 6) / CELL), c1 = Math.floor((hx + 6) / CELL), d0 = Math.floor((hz - 6) / CELL), d1 = Math.floor((hz + 6) / CELL);
      for (let ci = c0; ci <= c1 && !near; ci++) for (let di = d0; di <= d1 && !near; di++) {
        const h = ((ci * 73856093) ^ (di * 19349663)) & (HASH - 1);
        for (let j = ped_hash_head[h]; j >= 0; j = ped_hash_next[j]) {
          const px = j < NPA ? aX[j] : wX[j - NPA], pz = j < NPA ? aZ[j] : wZ[j - NPA];
          if ((px - hx) ** 2 + (pz - hz) ** 2 < 30) { near = true; break; }
        }
      }
    }
    if (near) {
      HY.shout = 1.7; HY.cool = 2.5 + rnd() * 3;
      const ac = o.getAudio && o.getAudio();
      if (ac && walk && HY.audioCool <= 0) {
        const d = Math.hypot(dpx, dpz);
        if (d < 28) { try { hellYeahSound(ac, 0.07 * (1 - d / 28)); } catch (e) { /* audio is optional */ } HY.audioCool = 7 + rnd() * 7; }
      }
    }
  }
  if (HY.shout > 0) HY.shout -= dt;
  if (HY.shout > 0 || !HY.cn) HY.ph += dt * (HY.shout > 0 ? 7 : 1.2);
  // bubble pops up while shouting
  const target = HY.shout > 0.15 ? 1 : 0;
  HY.pop += (target - HY.pop) * Math.min(1, dt * (target ? 14 : 8));
  const sp = HY.sprite, sc = HY.pop * (1 + 0.12 * Math.sin(Math.min(1, (1.7 - HY.shout) * 4) * Math.PI));
  sp.visible = HY.pop > 0.02;
  // anchored by its tail tip, 0.42 m over the top of his head (lower when he sits), and a bit bigger when seen from afar
  const dc = Math.hypot(camX - hx, camZ - hz), k = 1 + 0.9 * Math.min(1, Math.max(0, (dc - 20) / 100));
  sp.scale.set(2.6 * sc * k, 1.3 * sc * k, 1);
  sp.position.set(hx, HY.y + (HY.stop > 0 && HY.sit && HY.shout <= 0 && HY.v < 0.15 ? 1.58 : 2.15), hz);
}

// ------------------------------------------------------------------ the player (player/player.js drives this)
// setPlayer() each frame: mode 0 none, 1 on foot, 2 in a vehicle (an oriented box hl x hw moving at vx, vz).
// Cars queue behind / yield to the player's vehicle and to the cars the player left parked; walkers dodge it.
const PL = { mode: 0, x: 0, z: 0, yaw: 0, hl: 0.3, hw: 0.3, vx: 0, vz: 0, t: -1e9, contacts: 0 };
let frameDt = 0.016;
const HOP = 0.55;
function hopY(h) { const u = 1 - h / HOP; return u <= 0 || u >= 1 ? 0 : 1.4 * u * (1 - u); }    // a 0.35 m hop
const N_OBS = 24;
const obsX = new Float32Array(N_OBS), obsZ = new Float32Array(N_OBS), obsFX = new Float32Array(N_OBS), obsFZ = new Float32Array(N_OBS);
const obsHL = new Float32Array(N_OBS), obsHW = new Float32Array(N_OBS), obsVX = new Float32Array(N_OBS), obsVZ = new Float32Array(N_OBS);
let obsN = 0;
function addObs(x, z, yaw, hl, hw, vx, vz) {
  if (obsN >= N_OBS) return;
  const q = obsN++;
  obsX[q] = x; obsZ[q] = z; obsFX[q] = Math.sin(yaw); obsFZ[q] = Math.cos(yaw); obsHL[q] = hl; obsHW[q] = hw; obsVX[q] = vx; obsVZ[q] = vz;
}
function buildObstacles() {
  obsN = 0;
  if (PL.mode === 2) addObs(PL.x, PL.z, PL.yaw, PL.hl, PL.hw, PL.vx, PL.vz);
  for (let i = 0; i < NV; i++) if (cSeg[i] === -3 && cType[i] !== T_SCOOT) addObs(cX[i], cZ[i], cYaw[i], cLen[i] * 0.5, HW[cType[i]], 0, 0);
}
// people in front of (or under) the player's vehicle hop sideways out of its way
let _dgx = 0, _dgz = 0;
// Who: within ~1.5 m of the path line (the vehicle's half width + 0.7 m, at least 1.5 m). When: DODGE_T seconds before
// the front bumper would reach them (time to impact at the current speed), or at once if it is already on them.
// How far: just clear of its side (+0.55 m), at the speed needed to be clear in time (at least 2.5 m/s).
const DODGE_T = 0.9;
const dodgeLog = new Float32Array(32); let dodgeN = 0;      // bumper distance (m) at each dodge start, for checks
function dodgeTest(px, pz, fx, fz, sgn, v, dt) {
  const dx = px - PL.x, dz = pz - PL.z, a = dx * fx + dz * fz, l = dx * fz - dz * fx, aa = a * sgn;
  if (aa < -PL.hl - 0.6 || Math.abs(l) > Math.max(1.5, PL.hw + 0.7)) return 0;
  const inside = Math.abs(a) < PL.hl + 0.25 && Math.abs(l) < PL.hw + 0.25;
  const gap = aa - PL.hl, tti = gap / v;
  if (!inside && tti > DODGE_T) return 0;
  const need = PL.hw + 0.55 - Math.abs(l);
  if (need <= 0) return 0;
  const side = l >= 0 ? 1 : -1;
  const st = inside ? need : Math.min(need, Math.max(2.5, need / Math.max(0.2, tti)) * dt);
  _dgx = fz * side * st; _dgz = -fx * side * st;
  _dgGap = gap;
  return inside ? 2 : 1;
}
let _dgGap = 0;
function noteDodge() { dodgeLog[dodgeN++ & 31] = _dgGap; }
function dodgePass(dt) {
  const v = Math.hypot(PL.vx, PL.vz);
  if (v < 0.6) return;
  const fx = Math.sin(PL.yaw), fz = Math.cos(PL.yaw), sgn = PL.vx * fx + PL.vz * fz >= 0 ? 1 : -1;
  const R = PL.hl + v * DODGE_T + Math.max(1.5, PL.hw + 0.7) + 1;
  const c0 = Math.floor((PL.x - R) / CELL), c1 = Math.floor((PL.x + R) / CELL), d0 = Math.floor((PL.z - R) / CELL), d1 = Math.floor((PL.z + R) / CELL);
  for (let ci = c0; ci <= c1; ci++) for (let di = d0; di <= d1; di++) {
    const h = ((ci * 73856093) ^ (di * 19349663)) & (HASH - 1);
    for (let j = ped_hash_head[h]; j >= 0; j = ped_hash_next[j]) {
      if (j < NPA) {
        const r = dodgeTest(aX[j], aZ[j], fx, fz, sgn, v, dt);
        if (!r) continue;
        aDgX[j] += _dgx; aDgZ[j] += _dgz; aX[j] += _dgx; aZ[j] += _dgz; aPX[j] += _dgx; aPZ[j] += _dgz;
        if (aHop[j] <= 0 && !(aK[j] === K_USER && aState[j] === U_RIDE)) { aHop[j] = HOP; noteDodge(); }
        if (r === 2) PL.contacts++;
      } else {
        const w = j - NPA, r = dodgeTest(wX[w], wZ[w], fx, fz, sgn, v, dt);
        if (!r) continue;
        wX[w] += _dgx; wZ[w] += _dgz; if (wHop[w] <= 0) { wHop[w] = HOP; noteDodge(); } wTX[w] = wX[w]; wTZ[w] = wZ[w];
        if (r === 2) PL.contacts++;
      }
    }
  }
  for (let s = 0; s < nStatic; s++) {
    if (Math.abs(stX[s] - PL.x) > R || Math.abs(stZ[s] - PL.z) > R) continue;
    const r = dodgeTest(stX[s], stZ[s], fx, fz, sgn, v, dt);
    if (!r) continue;
    stX[s] += _dgx; stZ[s] += _dgz; if (stHop[s] <= 0) stHop[s] = HOP; stPose[s] = 0;
    if (r === 2) PL.contacts++;
  }
  for (let q = 0; q < N_EX; q++) {
    if (!exOn[q]) continue;
    const r = dodgeTest(exX[q], exZ[q], fx, fz, sgn, v, dt);
    if (!r) continue;
    exX[q] += _dgx; exZ[q] += _dgz; if (exHop[q] <= 0) exHop[q] = HOP;
    if (r === 2) PL.contacts++;
  }
}

// drivers (and cart passengers) who get out when the player takes their vehicle: they walk to the nearest walk and
// become an ordinary walker there (a walker out of sight is moved to that spot and given their clothes)
const exOn = new Uint8Array(N_EX), exX = new Float32Array(N_EX), exY = new Float32Array(N_EX), exZ = new Float32Array(N_EX), exYaw = new Float32Array(N_EX);
const exTX = new Float32Array(N_EX), exTZ = new Float32Array(N_EX), exTY = new Float32Array(N_EX), exY0 = new Float32Array(N_EX), exD0 = new Float32Array(N_EX);
const exNode = new Int32Array(N_EX), exLook = new Int32Array(N_EX), exPh = new Float32Array(N_EX), exAmp = new Float32Array(N_EX), exHop = new Float32Array(N_EX), exT = new Float32Array(N_EX);
let exLookBase = 0;
function ejectPed(lookSrc, x, y, z, yaw, delay) {
  let q = 0, oldest = -1e9;
  for (let k = 0; k < N_EX; k++) { if (!exOn[k]) { q = k; break; } if (exT[k] > oldest) { oldest = exT[k]; q = k; } }
  const L = exLookBase + q;
  if (lookSrc >= 0) { for (let c = 0; c < 4; c++) pedLook[4 * L + c] = pedLook[4 * lookSrc + c]; pedScale[L] = pedScale[lookSrc]; }
  else makeLook(L);
  exOn[q] = 1; exX[q] = x; exY[q] = y; exZ[q] = z; exYaw[q] = yaw; exT[q] = -delay; exLook[q] = L; exAmp[q] = 0; exHop[q] = 0;
  let best = 0, bd = 1e18;
  for (let n = 0; n < nPN; n++) { const d = (NODE_X[n] - x) ** 2 + (NODE_Z[n] - z) ** 2; if (d < bd && d > 4) { bd = d; best = n; } }
  const code = ADJ[ADJ_ST[best]], e = code >> 1;
  exNode[q] = best; exTX[q] = NODE_X[best]; exTZ[q] = NODE_Z[best];
  exTY[q] = PY[(code & 1) ? E_P0[e] + E_NP[e] - 1 : E_P0[e]]; exY0[q] = y; exD0[q] = Math.max(0.5, Math.sqrt(bd));
}
function stepEx(dt) {
  for (let q = 0; q < N_EX; q++) {
    if (!exOn[q]) continue;
    if (exHop[q] > 0) { exHop[q] -= dt; continue; }
    exT[q] += dt;
    if (exT[q] < 0) continue;
    const dx = exTX[q] - exX[q], dz = exTZ[q] - exZ[q], L = Math.hypot(dx, dz);
    if (L < 0.4 || exT[q] > 60) { handOff(q); continue; }
    const st = Math.min(L, 1.35 * dt);
    exX[q] += dx / L * st; exZ[q] += dz / L * st;
    exY[q] = exY0[q] + (exTY[q] - exY0[q]) * Math.max(0, Math.min(1, 1 - L / exD0[q]));
    exYaw[q] += wrapA(Math.atan2(dx, dz) - exYaw[q]) * Math.min(1, dt * 6);
    exAmp[q] += (1 - exAmp[q]) * Math.min(1, dt * 5);
    exPh[q] += 1.35 * dt / 0.72 * Math.PI;
  }
}
function handOff(q) {
  exOn[q] = 0;
  const node = exNode[q];
  for (let t = 0, j = (rnd() * N_WALK) | 0; t < 400; t++, j = (j + 1) % N_WALK) {
    if (aK[j] !== K_PED || !aOn[j] || visible(aX[j], aY[j] + 1, aZ[j], 2, 400)) continue;
    leaveXW(j);
    const na = ADJ_ST[node + 1] - ADJ_ST[node];
    enterEdge(j, ADJ[ADJ_ST[node] + ((rnd() * na) | 0)], node);
    aU[j] = 0; aDgX[j] = aDgZ[j] = 0; aHop[j] = 0; aV[j] = aVc[j]; aDest[j] = -1; aWait[j] = 0; aYaw[j] = exYaw[q];
    const L = aLook[j], S = exLook[q];
    for (let c = 0; c < 4; c++) pedLook[4 * L + c] = pedLook[4 * S + c];
    pedScale[L] = pedScale[S];
    place(j);
    return;
  }
}
// carts the player left: back on the nearest cart-able walk once nobody is looking; parked cars beyond 10: the oldest
// one out of sight goes back into traffic
const cPkP = new Float32Array(NPA), cPkR = new Float32Array(NPA);
function stepParked() {
  if (frameNo % 30) return;
  for (let c = 0; c < N_CART; c++) {
    const i = N_WALK + N_USER + c;
    if (aState[i] !== 3) continue;
    if ((aX[i] - plX) ** 2 + (aZ[i] - plZ) ** 2 < 3600 || visible(aX[i], aY[i] + 1, aZ[i], 3, 600)) continue;
    let be = -1, bs = 0, bd = 1e18;
    for (let e = 0; e < nPE; e++) {
      if (!(E_F[e] & F_CART)) continue;
      for (let k = 0; k < E_NP[e]; k++) { const p = E_P0[e] + k, d = (PX[p] - aX[i]) ** 2 + (PZ[p] - aZ[i]) ** 2; if (d < bd) { bd = d; be = e; bs = PS[p]; } }
    }
    if (be < 0) continue;
    aE[i] = be; aDir[i] = 1; aS[i] = Math.min(bs, E_LEN[be]); aKc[i] = 0; aState[i] = 0; aDest[i] = -1; aV[i] = 0; aT[i] = 0;
    pickLateral(i); aU[i] = aUT[i]; place(i);
  }
}
function capParked() {
  let n = 0, oldest = -1, ot = 1e18;
  for (let i = 0; i < NV; i++) if (cSeg[i] === -3) { n++; if (cParkT[i] < ot && !visible(cX[i], cY[i] + 1, cZ[i], 3, 700)) { ot = cParkT[i]; oldest = i; } }
  if (n > 10 && oldest >= 0) cSeg[oldest] = -1;     // (a traffic slot respawns at an entry; an extra slot is free again)
}
const TAKE = { kind: 0, id: 0, type: 0, paint: 0, acc: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0 };
function takeVehicle(kind, id) {
  const T = TAKE; T.kind = kind; T.id = id; T.roll = 0; T.pitch = 0;
  if (kind === 1) {
    const i = id, sg = cSeg[i];
    if (sg === -1 || sg === -2) return null;
    const t = cType[i];
    T.type = t; T.paint = cPaint[i]; T.acc = cAcc[i]; T.x = cX[i]; T.y = cY[i]; T.z = cZ[i]; T.yaw = cYaw[i]; T.pitch = cPitch[i];
    T.roll = sg === -3 ? cRoll[i] : 0; T.v = sg >= 0 ? cV[i] : 0;
    if (sg >= 0) {
      removeCar(i);
      const fx = Math.sin(cYaw[i]), fz = Math.cos(cYaw[i]), off = HW[t] + (t === T_SCOOT ? 0.35 : 0.5), fw = t === T_SCOOT ? 0 : t === T_BUS ? 4.6 : 0.25;
      ejectPed(t === T_SCOOT ? cLook[i] : -1, cX[i] + fz * off + fx * fw, cY[i], cZ[i] - fx * off + fz * fw, cYaw[i] + Math.PI / 2, 0.35);
    }
    cSeg[i] = -2; cHold[i] = 0; cV[i] = 0;
    return T;
  }
  if (kind === 2) {
    const i = id, st = aState[i];
    if (st === 2) return null;
    T.type = 6; T.paint = CART_BLUE; T.acc = 1; T.x = aX[i]; T.y = aY[i]; T.z = aZ[i]; T.yaw = aYaw[i]; T.v = st === 3 ? 0 : aV[i];
    if (st === 3) { T.pitch = cPkP[i]; T.roll = cPkR[i]; }
    else {
      const fx = Math.sin(aYaw[i]), fz = Math.cos(aYaw[i]);
      ejectPed(aLook[i], aX[i] + fz * 1.15 + fx * 0.2, aY[i], aZ[i] - fx * 1.15 + fz * 0.2, aYaw[i] + Math.PI / 2, 0.3);
      if (aPass[i] > 0) ejectPed(aLook[i] + 1, aX[i] - fz * 1.15 - fx * 0.8, aY[i], aZ[i] + fx * 1.15 - fz * 0.8, aYaw[i] - Math.PI / 2, 0.5);
      if (aPass[i] > 1) ejectPed(aLook[i] + 2, aX[i] + fz * 1.15 - fx * 0.8, aY[i], aZ[i] - fx * 1.15 - fz * 0.8, aYaw[i] + Math.PI / 2, 0.7);
    }
    aState[i] = 2; aHold[i] = 0; aV[i] = 0; aPass[i] = 0;
    return T;
  }
  if (kind === 3) {
    const sc = id, st = scState[sc];
    if (st === 2) return null;
    if (st === 0) unpark(sc);
    const u = st === 1 ? scUser[sc] : scRes[sc];      // its rider steps off / whoever was walking to it gives up
    if (u >= 0) { aSc[u] = -1; aState[u] = U_STROLL; aT[u] = 20 + rnd() * 30; aDest[u] = -1; aMask[u] = 0; aHold[u] = 0; pickLateral(u); }
    T.type = 7; T.paint = BRANDS_LIN[scBrand[sc]]; T.acc = 4; T.x = scX[sc]; T.y = scY[sc]; T.z = scZ[sc]; T.yaw = scYaw[sc]; T.roll = scRoll[sc];
    T.v = st === 1 && u >= 0 ? aV[u] : 0;
    scState[sc] = 2; scUser[sc] = -1; scRes[sc] = -1; scSpot[sc] = -1;
    return T;
  }
  return null;
}
function parkVehicle(kind, id, x, y, z, yaw, pitch, roll) {
  if (kind === 1) {
    cX[id] = x; cY[id] = y; cZ[id] = z; cYaw[id] = yaw; cPitch[id] = pitch; cRoll[id] = roll; cV[id] = 0; cHold[id] = 0;
    cSeg[id] = -3; cParkT[id] = nowS; capParked();
  } else if (kind === 2) {
    aX[id] = x; aY[id] = y; aZ[id] = z; aYaw[id] = yaw; cPkP[id] = pitch; cPkR[id] = roll; aV[id] = 0; aHold[id] = 0; aState[id] = 3;
  } else if (kind === 3) {
    for (let s = 0; s < SPOTS.length; s++) {         // right next to a scooter spot: into one of its slots
      const S = SPOTS[s];
      if (S.n < 6 && (S.x - x) ** 2 + (S.z - z) ** 2 < 9 && parkAt(id, s)) { scRoll[id] = 0; return; }
    }
    scState[id] = 3; scSpot[id] = -1; scX[id] = x; scY[id] = y; scZ[id] = z; scYaw[id] = yaw; scRoll[id] = 0;
  }
}
// a car that was not in the simulation (one of the streets module's parked cars) is parked by the player: give it a slot
function addParkedCar(type, paint, acc, x, y, z, yaw, pitch, roll) {
  let id = -1;
  for (let i = NV_SIM; i < NV; i++) if (cSeg[i] === -1) { id = i; break; }
  if (id < 0) { let ot = 1e18; for (let i = NV_SIM; i < NV; i++) if (cSeg[i] === -3 && cParkT[i] < ot) { ot = cParkT[i]; id = i; } }
  if (id < 0) return -1;
  cType[id] = type; cLen[id] = LEN[type]; cPaint[id] = paint; cAcc[id] = acc;
  parkVehicle(1, id, x, y, z, yaw, pitch, roll);
  return id;
}
// every vehicle within r: 12 floats each: kind (1 car/van/bus/road scooter, 2 cart, 3 shared scooter), id, x, y, z,
// yaw, half length, half width, speed, type (0 sedan 1 hatch 2 SUV 3 van 4 bus 5 road scooter 6 cart 7 shared scooter),
// pitch, roll
let _vnOut = null, _vnN = 0, _vnCap = 0;
function vnPut(kind, id, x, y, z, yaw, hl, hw, v, type, pitch, roll) {
  if (_vnN >= _vnCap) return;
  const o12 = _vnN++ * 12, a = _vnOut;
  a[o12] = kind; a[o12 + 1] = id; a[o12 + 2] = x; a[o12 + 3] = y; a[o12 + 4] = z; a[o12 + 5] = yaw;
  a[o12 + 6] = hl; a[o12 + 7] = hw; a[o12 + 8] = v; a[o12 + 9] = type; a[o12 + 10] = pitch; a[o12 + 11] = roll;
}
function vehiclesNear(x, z, r, out, withScooters) {
  _vnOut = out; _vnN = 0; _vnCap = (out.length / 12) | 0;
  if (!ready || !enabled) return 0;
  const r2 = r * r;
  for (let i = 0; i < NV; i++) {
    const sg = cSeg[i];
    if (sg === -1 || sg === -2) continue;
    if ((cX[i] - x) ** 2 + (cZ[i] - z) ** 2 > r2) continue;
    const t = cType[i];
    vnPut(1, i, cX[i], cY[i], cZ[i], cYaw[i], cLen[i] * 0.5, HW[t], sg >= 0 ? cV[i] : 0, t, cPitch[i], sg === -3 ? cRoll[i] : 0);
  }
  for (let c = 0; c < N_CART; c++) {
    const i = N_WALK + N_USER + c;
    if (aState[i] === 2 || (aX[i] - x) ** 2 + (aZ[i] - z) ** 2 > r2) continue;
    vnPut(2, i, aX[i], aY[i], aZ[i], aYaw[i], 1.375, 0.625, aState[i] === 3 ? 0 : aV[i], 6, aState[i] === 3 ? cPkP[i] : 0, aState[i] === 3 ? cPkR[i] : 0);
  }
  if (withScooters) for (let sc = 0; sc < N_SCOOTER; sc++) {
    const st = scState[sc];
    if (st === 2 || (st === 0 && scSpot[sc] < 0) || (scX[sc] - x) ** 2 + (scZ[sc] - z) ** 2 > r2) continue;
    vnPut(3, sc, scX[sc], scY[sc], scZ[sc], scYaw[sc], 0.5, 0.2, st === 1 && scUser[sc] >= 0 ? aV[scUser[sc]] : 0, 7, 0, scRoll[sc]);
  }
  return _vnN;
}
function requestStop(kind, id, on) {
  const f = on ? 1 : 0;
  if (kind === 1) cHold[id] = f;
  else if (kind === 2) aHold[id] = f;
  else if (kind === 3 && scState[id] === 1 && scUser[id] >= 0) aHold[scUser[id]] = f;
}
function speedOf(kind, id) {
  if (kind === 1) return cSeg[id] >= 0 ? cV[id] : 0;
  if (kind === 2) return aState[id] >= 2 ? 0 : aV[id];
  if (kind === 3) return scState[id] === 1 && scUser[id] >= 0 ? aV[scUser[id]] : 0;
  return 0;
}
function setPlayer(mode, x, z, yaw, hl, hw, vx, vz) {
  PL.mode = mode; PL.x = x; PL.z = z; PL.yaw = yaw; PL.hl = hl; PL.hw = hw; PL.vx = vx; PL.vz = vz; PL.t = performance.now();
  const c = PL.contacts; PL.contacts = 0;
  return c;
}
let ASSETS = null;

// ------------------------------------------------------------------ draw
const VMESH = ['sedan', 'hatch', 'suv', 'van', 'bus'];
function render() {
  // people on the walk graph (walkers, users), carts and their riders
  for (let i = 0; i < NPA; i++) {
    if (!aOn[i]) continue;
    const k = aK[i];
    if (k === K_CART) {
      if (aState[i] === 2 || !visible(aX[i], (aY[i] + aCy[i]) + 1, aZ[i], 3, 450)) continue;
      const yaw = aYaw[i];
      if (aState[i] === 3) { putVeh(M.cart, aX[i], (aY[i] + aCy[i]), aZ[i], yaw, cPkP[i], cPkR[i], CART_BLUE, 0, 1, 0); continue; }
      putVeh(M.cart, aX[i], (aY[i] + aCy[i]), aZ[i], yaw, 0, 0, CART_BLUE, aV[i] < 0.1 ? 1 : 0, 1, 0);
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
      // driver on the left of the front bench, passengers behind
      putPed(aLook[i], aX[i] + rx * 0.3 + fx * 0.18, (aY[i] + aCy[i]) + 0.38, aZ[i] + rz * 0.3 + fz * 0.18, yaw, 0, 0, 3);
      if (aPass[i] > 0) putPed(aLook[i] + 1, aX[i] - rx * 0.28 - fx * 0.8, (aY[i] + aCy[i]) + 0.38, aZ[i] - rz * 0.28 - fz * 0.8, yaw, 0, 0, 3);
      if (aPass[i] > 1) putPed(aLook[i] + 2, aX[i] + rx * 0.28 - fx * 0.8, (aY[i] + aCy[i]) + 0.38, aZ[i] + rz * 0.28 - fz * 0.8, yaw, 0, 0, 3);
      continue;
    }
    if (!visible(aX[i], (aY[i] + aCy[i]) + 1, aZ[i], 1.2, 320)) continue;
    if (k === K_USER && aState[i] === U_RIDE && aSc[i] >= 0) {
      putPed(aLook[i], aX[i], (aY[i] + aCy[i]) + 0.15, aZ[i], aYaw[i], 0, 0, 2);
      continue;     // the scooter itself is drawn with the scooters
    }
    if (aFade[i] > 0) { aFade[i] -= frameDt; pedFS = 1 - Math.max(0, aFade[i]) / FADE; }
    if (aHop[i] > 0) putPed(aLook[i], aX[i], (aY[i] + aCy[i]) + hopY(aHop[i]), aZ[i], aYaw[i], nowS * 9, 1, 4);
    else putPed(aLook[i], aX[i], (aY[i] + aCy[i]), aZ[i], aYaw[i], aPh[i], aAmp[i], aRub[i] === 2 ? 5 : 0);
    pedFS = 1;
  }
  for (let w = 0; w < NWA; w++) {
    if (!wOn[w] || !visible(wX[w], (wY[w] + wCy[w]) + 1, wZ[w], 1.2, 320)) continue;
    if (wFade[w] > 0) { wFade[w] -= frameDt; pedFS = 1 - Math.max(0, wFade[w]) / FADE; }
    if (wHop[w] > 0) putPed(wLook[w], wX[w], (wY[w] + wCy[w]) + hopY(wHop[w]), wZ[w], wYaw[w], nowS * 9, 1, 4);
    else { sealPush(wX[w], wZ[w], wYaw[w], wSeal, w); putPed(wLook[w], wX[w] + _sox, (wY[w] + wCy[w]), wZ[w] + _soz, wYaw[w], wPh[w], wAmp[w], 0); }
    pedFS = 1;
  }
  for (let q = 0; q < N_EX; q++) {
    if (!exOn[q] || !visible(exX[q], exY[q] + 1, exZ[q], 1.2, 320)) continue;
    putPed(exLook[q], exX[q], exY[q] + (exHop[q] > 0 ? hopY(exHop[q]) : 0), exZ[q], exYaw[q], exHop[q] > 0 ? nowS * 9 : exPh[q], exHop[q] > 0 ? 1 : exAmp[q], exHop[q] > 0 ? 4 : 0);
  }
  for (let s = 0; s < nStatic; s++) {
    if (!stOn[s]) continue;
    if (stHop[s] > 0) { stHop[s] -= frameDt; if (visible(stX[s], (stY[s] + stCy[s]) + 1, stZ[s], 1.2, 280)) putPed(stLook[s], stX[s], (stY[s] + stCy[s]) + hopY(Math.max(0, stHop[s])), stZ[s], stYaw[s], nowS * 9, 1, 4); continue; }
    if (visible(stX[s], (stY[s] + stCy[s]) + 1, stZ[s], 1.2, 280)) putPed(stLook[s], stX[s], (stY[s] + stCy[s]), stZ[s], stYaw[s], nowS * 0.7 + s, stPose[s] ? 0 : 0.05, stPose[s]);
  }
  // the Hell Yeah guy
  if (HY.rec && visible(HY.x, HY.y + 1, HY.z, 1.5, 400)) {      // his own one-instance mesh (HERO shader variant)
    const r = HY.rec, ch = HY.shout > 0, sit = HY.stop > 0 && HY.sit && !ch && HY.v < 0.15, a = r.attrs.aAnim.array, l = r.attrs.aLook.array, i4 = HY.look * 4;
    putMatrix(r, HY.x, HY.y, HY.z, HY.yaw + (ch ? Math.sin(HY.ph * 0.5) * 0.25 : 0), 0, 0, 1);
    a[0] = HY.ph; a[1] = ch ? 1 : sit ? 0.05 : Math.max(HY.amp, 0.06); a[2] = ch ? 4 : sit ? 1 : 0; a[3] = pedScale[HY.look] * pedFS;
    l[0] = pedLook[i4]; l[1] = pedLook[i4 + 1]; l[2] = pedLook[i4 + 2]; l[3] = pedLook[i4 + 3];
    r.n = 1;
  }
  // vehicles
  for (let i = 0; i < NV; i++) {
    const sg = cSeg[i];
    if (sg === -3) {          // parked by the player
      const t = cType[i];
      if (visible(cX[i], cY[i] + 1, cZ[i], t === T_BUS ? 7 : 3, 700)) putVeh(M[t === T_SCOOT ? 'scooter' : VMESH[t]], cX[i], cY[i], cZ[i], cYaw[i], cPitch[i], cRoll[i], cPaint[i], 0, cAcc[i], 0);
      continue;
    }
    if (sg < 0) continue;
    const t = cType[i];
    if (!visible(cX[i], cY[i] + 1, cZ[i], t === T_BUS ? 7 : 3, t === T_SCOOT ? 300 : 700)) continue;
    if (t === T_SCOOT) {
      putVeh(M.scooter, cX[i], cY[i], cZ[i], cYaw[i], cPitch[i], 0, cPaint[i], cBrake[i], 4, 0);
      { const cp = cPitch[i], o = 0.15 * Math.sin(cp); putPed(cLook[i], cX[i] + Math.sin(cYaw[i]) * o, cY[i] + 0.15 * Math.cos(cp), cZ[i] + Math.cos(cYaw[i]) * o, cYaw[i], cp, 0, 2); }   // on the deck, pitched with it (the hands are on the grips)
      continue;
    }
    putVeh(M[VMESH[t]], cX[i], cY[i], cZ[i], cYaw[i], cPitch[i], 0, cPaint[i], cBrake[i], cAcc[i], 0);
  }
  // shared scooters: parked ones and the ones being ridden
  for (let sc = 0; sc < N_SCOOTER; sc++) {
    if (scState[sc] === 1) {
      const u = scUser[sc]; if (u < 0) continue;
      scX[sc] = aX[u]; scY[sc] = aY[u]; scZ[sc] = aZ[u]; scYaw[sc] = aYaw[u];
    } else if (scState[sc] === 2) continue;                    // held by the player
    else if (scState[sc] !== 3 && scSpot[sc] < 0) continue;   // (3: left loose by the player)
    if (!visible(scX[sc], scY[sc] + 0.5, scZ[sc], 1, 220)) continue;
    const roll = scRoll[sc];
    putVeh(M.scooter, scX[sc], scY[sc] + (roll ? 0.24 : 0), scZ[sc], scYaw[sc], 0, roll, BRANDS_LIN[scBrand[sc]], 0, 4, 0);
  }
  for (let q = 0; q < MESHES.length; q++) flush(MESHES[q]);
}

// ------------------------------------------------------------------ api
const api = {
  update,
  setEnabled(on) { enabled = on; if (group) group.visible = on && ready; },
  get ready() { return ready; },
  stats() {
    let walkers = 0, users = 0, riding = 0, carts = 0, cars = 0, rs = 0, parked = 0, knocked = 0;
    for (let i = 0; i < NPA; i++) if (aOn[i]) { if (aK[i] === K_PED) walkers++; else if (aK[i] === K_USER) { users++; if (aState[i] === U_RIDE) riding++; } else carts++; }
    for (let i = 0; i < NV; i++) if (cSeg[i] >= 0) { if (cType[i] === T_SCOOT) rs++; else cars++; }
    for (let sc = 0; sc < N_SCOOTER; sc++) if (scSpot[sc] >= 0) { parked++; if (scRoll[sc]) knocked++; }
    const drawn = {}; for (const k in M) if (M[k].mesh) drawn[k] = M[k].mesh.count;
    return { ...stats, density, emaFrame: +emaFrame.toFixed(1), emaLifeMs: +emaLife.toFixed(3), lastLifeMs: +lifeMs.toFixed(3), walkers, wanderers: wOn.reduce((a, b) => a + b, 0), statics: nStatic, pop: { ...popLog, tgtWalk, tgtWander, tgtCar }, users, riding, carts, cars, roadScooters: rs, parked, knocked, drawn, xwBusy: xwPeds.reduce((a, b) => a + (b > 0 ? 1 : 0), 0) };
  },
  // superstition checks: audit(on, reset) counts walker positions near the seals; rub(p) sets the share who rub the ball; forceRub() sends the nearest walker
  audit(on, reset) { AUDIT.on = !!on; if (reset) { AUDIT.samples = AUDIT.inside = AUDIT.near = AUDIT.close = 0; AUDIT.minD = 1e9; } return { ...AUDIT, rc: SEAL_RC, rub: { ...rubStats, busy: slotOwner.filter((q) => q >= 0).length } }; },
  benchSeal(n) { const t = performance.now(); for (let k = 0; k < n; k++) { for (let i = 0; i < NPA; i++) sealPush(aX[i], aZ[i], aTn[i], aSeal, i); for (let w = 0; w < NWA; w++) sealPush(wX[w], wZ[w], wYaw[w], wSeal, w); } return (performance.now() - t) / n; },
  seals(on) { sealsOn = !!on; },
  rub(p) { if (p != null) rubChance = p; return rubChance; },
  rubHold(m) { rubHold = m; },
  forceRub(dx, dz) { let b = -1, bd = 1e9; for (let i = 0; i < N_WALK; i++) if (aOn[i] && !aRub[i]) { const d = (aX[i] - BALL.x) ** 2 + (aZ[i] - BALL.z) ** 2; if (d < bd) { bd = d; b = i; } } const c = rubChance; rubChance = 1; if (b >= 0 && dx !== undefined) { aX[b] = BALL.x + dx; aZ[b] = BALL.z + dz; aY[b] = ballY === ballY ? ballY : aY[b]; } if (b >= 0 && bd < RUB_R2 * 2.25 || dx !== undefined) rubConsider(b); rubChance = c; return b >= 0 ? Math.sqrt(bd) : -1; },
  setDensity(d) { fixedDensity = d != null; if (d != null) density = d; },
  // the player (player/player.js)
  setPlayer, vehiclesNear, takeVehicle, parkVehicle, addParkedCar, requestStop, speedOf,
  get assets() { return ASSETS; },
  get uNight() { return M.uniforms ? M.uniforms.uNight.value : 0; },
  bake, bakeSurfaces, surfaceTester, bakeTruth,
  groundCorrection(on) { corrOn = !!on; if (!on) { aCy.fill(0); wCy.fill(0); stCy.fill(0); } return corrOn; },   // dev: switch the run-time correction off/on
  bridgePoints() { const o2 = []; for (let i = 0; i < NPTS; i += 1) if (PF[i]) o2.push([Math.round(PX[i]), Math.round(PZ[i]), Math.round(PY[i] * 100) / 100]); return o2; },
  polyJumps(minDy = 0.3, minSlope = 0.9) {   // dev: steep jumps along the walk polylines (a baked height that left the surface: roof, canopy, sunk step)
    const out = []; let n = 0, tot = 0;
    for (let e = 0; e < nPE; e++) for (let i = E_P0[e]; i < E_P0[e] + E_NP[e] - 1; i++) {
      tot++; const ds = Math.max(0.2, Math.hypot(PX[i + 1] - PX[i], PZ[i + 1] - PZ[i])), dy = PY[i + 1] - PY[i];
      if (Math.abs(dy) > minDy && Math.abs(dy) / ds > minSlope) { n++; if (out.length < 400) out.push([Math.round(PX[i]), Math.round(PZ[i]), Math.round(dy * 100) / 100, Math.round(ds * 10) / 10]); }
    }
    return { n, tot, list: out };
  },
  ptsAround(x, z, n = 4) {   // dev: heights of the walk polyline points around (x, z), and the walkable surfaces in the column under the nearest
    let b = 0, bd = 1e18; for (let e = 0; e < nPE; e++) for (let i = E_P0[e]; i < E_P0[e] + E_NP[e]; i++) { const d = (PX[i] - x) ** 2 + (PZ[i] - z) ** 2; if (d < bd) { bd = d; b = i; } }
    let e0 = 0; for (let e = 0; e < nPE; e++) if (b >= E_P0[e] && b < E_P0[e] + E_NP[e]) { e0 = e; break; }
    const pts = []; for (let i = Math.max(E_P0[e0], b - n); i <= Math.min(E_P0[e0] + E_NP[e0] - 1, b + n); i++) pts.push([i - b, Math.round(PX[i]), Math.round(PZ[i]), Math.round(PY[i] * 100) / 100, PF[i]]);
    const col = []; if (getCol()) { let from = PY[b] + 12; for (let k = 0; k < 8; k++) { const t = COL.cast(PX[b], from, PZ[b], 0, -1, 0, 60, 1); if (!(t < Infinity)) break; const g = from - t; col.push([Math.round(g * 100) / 100, COL.cast(PX[b], g + 0.03, PZ[b], 0, 1, 0, 1.8, 0) === Infinity ? 'clear' : 'low']); from = g - 0.04; } }
    return { edge: e0, np: E_NP[e0], pts, col };
  },
  truthAt(x, z, ref, up = 1.0) { return getCol() ? walkTopClear(x, z, ref, up) : NaN; },
  probe(n = 300) { const t = performance.now(); for (let i = 0; i < n; i++) o.groundY(PX[(i * 131) % NPTS], PZ[(i * 131) % NPTS]); return (performance.now() - t) / n; },
  debug: () => ({ cX, cY, cZ, cYaw, cType, cSeg, cS, cV, aX, aZ, aY, aYaw, aPh, aAmp, aV, aOn, aE, aK, aState, wY, wOn, stX, stY, stZ, stOn, get nStatic() { return nStatic; }, aCy, wCy, stCy, dodgeLog, get dodgeN() { return dodgeN; }, wX, wZ, nSeg, nLane, S_LEN, segOcc, xwPeds, SPOTS, HY }),
};
