// LIFE: traffic, pedestrians, campus accessibility carts, shared scooters and the Hell Yeah guy on Telegraph.
// Loaded by app.js after the map is shown; update(dt, now) is called every frame. Graphs come precomputed from
// opus/gen (life.bin); ground heights are sampled once at start-up with the map's own sampler (time-sliced).
// Everything is typed arrays and a handful of InstancedMeshes; nothing is allocated per frame.
import { personGeometry, personMaterial, vehicleGeometries, vehicleMaterial, bubbleTexture } from './meshes.js?v=1';

const VER = 1;
// default population (the adaptive density scales the active share of walkers, wanderers and cars)
const N_WALK = 1400, N_WANDER = 320, N_STATIC = 130, N_USER = 44, N_CART = 7, N_CAR = 240, N_RSCOOT = 20, N_SCOOTER = 140;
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
async function sampleHeights(onProgress) {
  const slice = window.__LIFE_SLICE__ || 25;      // (a bake run sets a long slice)
  let t = performance.now();
  for (let i = 0; i < NPTS; i++) {
    PY[i] = o.groundY(PX[i], PZ[i]);
    if ((i & 31) === 0 && performance.now() - t > slice) { onProgress(i / NPTS); await frame(); t = performance.now(); }
  }
  // spikes (a bench or planter right on the line): median of 3 along every polyline; bridges: straight between
  // the abutments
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
  mesh.count = n;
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
const pedLook = new Float32Array((N_WALK + N_WANDER + N_STATIC + N_USER + N_CART * 3 + N_RSCOOT + 2) * 4);
const pedScale = new Float32Array(pedLook.length / 4);
function makeLook(i) {
  const sh = SHIRTS[(rnd() * SHIRTS.length) | 0], pa = PANTS[(rnd() * PANTS.length) | 0];
  pedLook[4 * i] = sh; pedLook[4 * i + 1] = pa; pedLook[4 * i + 2] = ((rnd() * 6) | 0) * 16 + ((rnd() * 6) | 0);
  pedLook[4 * i + 3] = rnd() < 0.42 ? 1 + ((rnd() * 6) | 0) : 0;
  pedScale[i] = 0.92 + rnd() * 0.16;
}
function putPed(lookIdx, x, y, z, yaw, phase, amp, pose) {
  const r = M.ped;
  putMatrix(r, x, y, z, yaw, 0, 0, 1);
  const a = r.attrs.aAnim.array, l = r.attrs.aLook.array, o4 = r.n * 4, i4 = lookIdx * 4;
  a[o4] = phase; a[o4 + 1] = amp; a[o4 + 2] = pose; a[o4 + 3] = pedScale[lookIdx];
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
const aDest = new Int32Array(NPA).fill(-1), aMask = new Uint8Array(NPA), aState = new Uint8Array(NPA), aT = new Float32Array(NPA), aTgt = new Int32Array(NPA).fill(-1);
const aSc = new Int32Array(NPA).fill(-1), aPass = new Uint8Array(NPA), aHold = new Uint8Array(NPA);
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
const stX = new Float32Array(N_STATIC), stY = new Float32Array(N_STATIC), stZ = new Float32Array(N_STATIC), stYaw = new Float32Array(N_STATIC), stPose = new Uint8Array(N_STATIC), stLook = new Int32Array(N_STATIC), stDay = new Uint8Array(N_STATIC);
let nStatic = 0;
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
const NV = N_CAR + N_RSCOOT;
const cSeg = new Int32Array(NV).fill(-1), cS = new Float32Array(NV), cV = new Float32Array(NV), cNext = new Int32Array(NV).fill(-1), cK = new Int32Array(NV);
const cType = new Uint8Array(NV), cLen = new Float32Array(NV), cDrv = new Float32Array(NV), cStopDone = new Uint8Array(NV), cWait = new Float32Array(NV);
const cStuck = new Float32Array(NV), cClaim = new Int32Array(NV).fill(-1), cLink = new Int32Array(NV).fill(-1), cOn = new Uint8Array(NV);
const cX = new Float32Array(NV), cY = new Float32Array(NV), cZ = new Float32Array(NV), cYaw = new Float32Array(NV), cPitch = new Float32Array(NV);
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
const HY = { look: 0, y: 0, shout: 0, cool: 0, ph: 0, sprite: null, pop: 0, audioCool: 0 };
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
  _mat4 = new THREE.Matrix4();
  group = new THREE.Group(); group.name = 'life'; group.visible = false;
  // meshes
  const uniforms = { uNight: { value: 0 } };
  const pmat = personMaterial(THREE), vmat = vehicleMaterial(THREE, uniforms);
  const VG = vehicleGeometries(THREE);
  makeMesh('ped', personGeometry(THREE), pmat, pedLook.length / 4, [['aAnim', 4], ['aLook', 4]]);
  const vAttrs = [['aPaint', 3], ['aState', 4]];
  makeMesh('sedan', VG.sedan, vmat, N_CAR, vAttrs); makeMesh('hatch', VG.hatch, vmat, N_CAR, vAttrs); makeMesh('suv', VG.suv, vmat, N_CAR, vAttrs);
  makeMesh('van', VG.van, vmat, 16, vAttrs); makeMesh('bus', VG.bus, vmat, 4, vAttrs); makeMesh('cart', VG.cart, vmat, N_CART, vAttrs);
  makeMesh('scooter', VG.scooter, vmat, N_SCOOTER + N_RSCOOT, vAttrs);
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTexture(THREE), transparent: true, depthWrite: false, fog: false }));
  bubble.scale.set(0, 0, 1); bubble.visible = false; group.add(bubble); HY.sprite = bubble;
  M.uniforms = uniforms;
  // state arrays
  xwPeds = new Int16Array(nXW); xwCar = new Uint8Array(nXW); xwNear = new Uint8Array(nXW); xwWait = new Uint8Array(nXW); xwWaitPrev = new Uint8Array(nXW);
  segHead = new Int32Array(nSeg).fill(-1); segOcc = new Int16Array(nSeg);
  hpN = new Int32Array(2 * nPE + 16); hpD = new Float32Array(2 * nPE + 16); dist = new Float32Array(nPN);
  ped_hash_head = new Int32Array(HASH); ped_hash_next = new Int32Array(NPA + NWA);
  // heights
  const th = performance.now();
  stats.baked = await loadHeights();
  if (!stats.baked) await sampleHeights(() => {});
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
      stLook[s] = look; makeLook(look++);
    }
  }
  // vehicles
  for (let i = 0; i < NV; i++) {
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
  HY.look = look; makeLook(look++);
  pedLook[4 * HY.look] = 0xfdb515; pedLook[4 * HY.look + 1] = 0x003262; pedLook[4 * HY.look + 2] = 3 * 16 + 4; pedLook[4 * HY.look + 3] = 0; pedScale[HY.look] = 1.04;
  HY.y = nearestPointY(HELL_YEAH.x, HELL_YEAH.z);
}

// ------------------------------------------------------------------ per-frame update
let todPed = 1, todCar = 1, nWalkOn = N_WALK, nWanderOn = N_WANDER, nCarOn = N_CAR;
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
    else if ((emaFrame > 28 || emaLife > 2.2) && density > floor) density = Math.max(floor, density - 0.15);
    else if (emaFrame < 19 && emaLife < 1.3 && density < 1) density = Math.min(1, density + 0.1);
  }
  timeOfDay(o.getHour());
  camera.updateMatrixWorld(); camX = camera.position.x; camY = camera.position.y; camZ = camera.position.z;
  setFrustum();
  walk = o.isWalk(); plX = camX; plZ = camZ;
  const wantWalk = Math.round(N_WALK * density * todPed), wantWander = Math.round(N_WANDER * density * todPed), wantCar = Math.round(N_CAR * density * todCar);
  // deactivate / activate
  for (let i = wantWalk; i < nWalkOn; i++) { leaveXW(i); }
  nWalkOn = wantWalk; nWanderOn = wantWander;
  if (wantCar !== nCarOn) {
    for (let i = wantCar; i < nCarOn; i++) if (i >= 2) removeCar(i);
    for (let i = nCarOn; i < wantCar; i++) if (cSeg[i] < 0) respawnCar(i, false);
    nCarOn = Math.max(2, wantCar);
  }
  stepVehicles(dt);
  xwWaitPrev.set(xwWait); xwWait.fill(0);
  buildHash();
  stepPathAgents(dt);
  stepWanderers(dt);
  stepHellYeah(dt);
  render();
  lifeMs = performance.now() - t0;
  emaLife += (lifeMs - emaLife) * 0.05;
}

// ---- vehicles
function stepVehicles(dt) {
  xwCar.fill(0); xwNear.fill(0);
  for (let i = 0; i < NV; i++) {
    if (i < N_CAR && i >= nCarOn && i >= 2) continue;
    let seg = cSeg[i];
    if (seg < 0) { if (rnd() < 0.05) respawnCar(i, false); continue; }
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
    if (walk) {
      const dx = plX - cX[i], dz = plZ - cZ[i], fx = Math.sin(cYaw[i]), fz = Math.cos(cYaw[i]);
      const ahead = dx * fx + dz * fz;
      if (ahead > 0 && ahead < 30 && Math.abs(dx * fz - dz * fx) < (scoot ? 1.0 : 1.9)) stopD = Math.min(stopD, Math.max(0, ahead - half - 2.5));
    }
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
  for (let w = 0; w < nWanderOn; w++) {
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

// ---- walkers, users, carts
function stepPathAgents(dt) {
  for (let i = 0; i < NPA; i++) {
    const k = aK[i];
    if (k === K_PED && i >= nWalkOn) { aOn[i] = 0; continue; }
    aOn[i] = 1;
    // level of detail: far agents step every 4th frame with 4 x dt
    const dx0 = aX[i] - camX, dz0 = aZ[i] - camZ, far = dx0 * dx0 + dz0 * dz0 > 160 * 160;
    if (far && ((i + frameNo) & 3) !== 0 && k !== K_USER) continue;
    const ddt = far && k !== K_USER ? dt * 4 : dt;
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
    else { place(i); return; }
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
  // the player
  if (walk) {
    const dx = plX - aX[i], dz = plZ - aZ[i];
    if (dx * dx + dz * dz < 36) {
      const fx = _txOf(i), fz = _tzOf(i), ah = dx * fx + dz * fz, lat = dx * fz - dz * fx;
      if (ah > 0 && Math.abs(lat) < (k === K_CART ? 1.6 : 0.9)) {
        if (k === K_CART) { if (ah < 5) vt = 0; }
        else {
          const rl = edgeSide(e, d, true), ll = edgeSide(e, d, false);
          aUT[i] = lat > 0 ? Math.max(-ll - 0.6, -lat - 0.5) : Math.min(rl + 0.6, -lat + 0.5);
          if (ah < 1.1) vt = 0;
        }
      }
    }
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
  const du = ut - aU[i], ur = (riding ? 1.2 : 0.6) * dt;
  aU[i] += du > ur ? ur : du < -ur ? -ur : du;
  if (aU[i] > rl + 0.7) aU[i] = rl + 0.7; if (aU[i] < -ll - 0.7) aU[i] = -ll - 0.7;
  place(i);
  // animation
  if (k !== K_CART) {
    aAmp[i] += ((v > 0.15 && !riding ? Math.min(1, v / 1.3) : 0) - aAmp[i]) * Math.min(1, dt * 6);
    aPh[i] += v * dt / 0.72 * Math.PI;
  }
}
function edgeCodeFrom(e, node) { return e * 2 + (E_A[e] === node ? 0 : 1); }
function _txOf(i) { return Math.sin(aYaw[i]); }     // travel direction (the yaw already faces it)
function _tzOf(i) { return Math.cos(aYaw[i]); }
function place(i) {
  const e = aE[i], d = aDir[i];
  const k = locate(E_P0[e], E_NP[e], aS[i], aKc[i]); aKc[i] = k;
  const tx = _tx * d, tz = _tz * d;
  aX[i] = _x - tz * aU[i]; aZ[i] = _z + tx * aU[i]; aY[i] = _y;
  // the path tangent is already the travel direction once multiplied by d; local +z faces it
  const ty = Math.atan2(tx, tz);
  aYaw[i] += wrapA(ty - aYaw[i]) * 0.25;
}

// ---- wanderers
function stepWanderers(dt) {
  for (let w = 0; w < nWanderOn; w++) {
    const dx0 = wX[w] - camX, dz0 = wZ[w] - camZ, far = dx0 * dx0 + dz0 * dz0 > 160 * 160;
    if (far && ((w + frameNo) & 3) !== 0) continue;
    const ddt = far ? dt * 4 : dt;
    if (wWait[w] > 0) { wWait[w] -= ddt; wAmp[w] += (0 - wAmp[w]) * Math.min(1, ddt * 5); if (wWait[w] <= 0) wanderTarget(w); continue; }
    let dx = wTX[w] - wX[w], dz = wTZ[w] - wZ[w];
    const L = Math.hypot(dx, dz);
    if (L < 0.3) { wWait[w] = rnd() < 0.5 ? rnd() * 3 : 3 + rnd() * 12; continue; }
    let v = wV[w];
    if (walk) {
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
  const hx = HELL_YEAH.x, hz = HELL_YEAH.z;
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
  HY.ph += dt * (HY.shout > 0 ? 7 : 1.2);
  // bubble pops up while shouting
  const target = HY.shout > 0.15 ? 1 : 0;
  HY.pop += (target - HY.pop) * Math.min(1, dt * (target ? 14 : 8));
  const sp = HY.sprite, sc = HY.pop * (1 + 0.12 * Math.sin(Math.min(1, (1.7 - HY.shout) * 4) * Math.PI));
  sp.visible = HY.pop > 0.02;
  sp.scale.set(3.0 * sc, 1.5 * sc, 1);
  sp.position.set(hx + 0.8, HY.y + 2.75, hz);
}

// ------------------------------------------------------------------ draw
const VMESH = ['sedan', 'hatch', 'suv', 'van', 'bus'];
function render() {
  // people on the walk graph (walkers, users), carts and their riders
  for (let i = 0; i < NPA; i++) {
    if (!aOn[i]) continue;
    const k = aK[i];
    if (k === K_CART) {
      if (!visible(aX[i], aY[i] + 1, aZ[i], 3, 450)) continue;
      const yaw = aYaw[i];
      putVeh(M.cart, aX[i], aY[i], aZ[i], yaw, 0, 0, CART_BLUE, aV[i] < 0.1 ? 1 : 0, 1, 0);
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = fz, rz = -fx;
      // driver on the left of the front bench, passengers behind
      putPed(aLook[i], aX[i] + rx * 0.3 + fx * 0.18, aY[i] + 0.38, aZ[i] + rz * 0.3 + fz * 0.18, yaw, 0, 0, 3);
      if (aPass[i] > 0) putPed(aLook[i] + 1, aX[i] - rx * 0.28 - fx * 0.8, aY[i] + 0.38, aZ[i] - rz * 0.28 - fz * 0.8, yaw, 0, 0, 3);
      if (aPass[i] > 1) putPed(aLook[i] + 2, aX[i] + rx * 0.28 - fx * 0.8, aY[i] + 0.38, aZ[i] + rz * 0.28 - fz * 0.8, yaw, 0, 0, 3);
      continue;
    }
    if (!visible(aX[i], aY[i] + 1, aZ[i], 1.2, 320)) continue;
    if (k === K_USER && aState[i] === U_RIDE && aSc[i] >= 0) {
      putPed(aLook[i], aX[i], aY[i] + 0.15, aZ[i], aYaw[i], 0, 0, 2);
      continue;     // the scooter itself is drawn with the scooters
    }
    putPed(aLook[i], aX[i], aY[i], aZ[i], aYaw[i], aPh[i], aAmp[i], 0);
  }
  for (let w = 0; w < nWanderOn; w++) if (visible(wX[w], wY[w] + 1, wZ[w], 1.2, 320)) putPed(wLook[w], wX[w], wY[w], wZ[w], wYaw[w], wPh[w], wAmp[w], 0);
  const dayStatic = todPed > 0.6;
  for (let s = 0; s < nStatic; s++) {
    if (stDay[s] && !dayStatic) continue;
    if (!dayStatic && (s & 3)) continue;
    if (visible(stX[s], stY[s] + 1, stZ[s], 1.2, 280)) putPed(stLook[s], stX[s], stY[s], stZ[s], stYaw[s], nowS * 0.7 + s, stPose[s] ? 0 : 0.05, stPose[s]);
  }
  // the Hell Yeah guy
  if (visible(HELL_YEAH.x, HY.y + 1, HELL_YEAH.z, 1.5, 400)) putPed(HY.look, HELL_YEAH.x, HY.y, HELL_YEAH.z, HELL_YEAH.yaw + (HY.shout > 0 ? Math.sin(HY.ph * 0.5) * 0.25 : 0), HY.ph, HY.shout > 0 ? 1 : 0.06, HY.shout > 0 ? 4 : 0);
  // vehicles
  for (let i = 0; i < NV; i++) {
    if (cSeg[i] < 0 || (i < N_CAR && i >= nCarOn && i >= 2)) continue;
    const t = cType[i];
    if (!visible(cX[i], cY[i] + 1, cZ[i], t === T_BUS ? 7 : 3, t === T_SCOOT ? 300 : 700)) continue;
    if (t === T_SCOOT) {
      putVeh(M.scooter, cX[i], cY[i], cZ[i], cYaw[i], cPitch[i], 0, cPaint[i], cBrake[i], 4, 0);
      putPed(cLook[i], cX[i], cY[i] + 0.15, cZ[i], cYaw[i], 0, 0, 2);
      continue;
    }
    putVeh(M[VMESH[t]], cX[i], cY[i], cZ[i], cYaw[i], cPitch[i], 0, cPaint[i], cBrake[i], cAcc[i], 0);
  }
  // shared scooters: parked ones and the ones being ridden
  for (let sc = 0; sc < N_SCOOTER; sc++) {
    if (scState[sc] === 1) {
      const u = scUser[sc]; if (u < 0) continue;
      scX[sc] = aX[u]; scY[sc] = aY[u]; scZ[sc] = aZ[u]; scYaw[sc] = aYaw[u];
    } else if (scSpot[sc] < 0) continue;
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
    for (let i = 0; i < NV; i++) if (cSeg[i] >= 0 && !(i < N_CAR && i >= nCarOn && i >= 2)) { if (cType[i] === T_SCOOT) rs++; else cars++; }
    for (let sc = 0; sc < N_SCOOTER; sc++) if (scSpot[sc] >= 0) { parked++; if (scRoll[sc]) knocked++; }
    const drawn = {}; for (const k in M) if (M[k].mesh) drawn[k] = M[k].mesh.count;
    return { ...stats, density, emaFrame: +emaFrame.toFixed(1), emaLifeMs: +emaLife.toFixed(3), lastLifeMs: +lifeMs.toFixed(3), walkers, wanderers: nWanderOn, statics: nStatic, users, riding, carts, cars, roadScooters: rs, parked, knocked, drawn, xwBusy: xwPeds.reduce((a, b) => a + (b > 0 ? 1 : 0), 0) };
  },
  setDensity(d) { fixedDensity = d != null; if (d != null) density = d; },
  bake, bakeSurfaces, surfaceTester,
  probe(n = 300) { const t = performance.now(); for (let i = 0; i < n; i++) o.groundY(PX[(i * 131) % NPTS], PZ[(i * 131) % NPTS]); return (performance.now() - t) / n; },
  debug: () => ({ cX, cY, cZ, cYaw, cType, cSeg, cV, aX, aZ, aY, aE, aK, aState, wX, wZ, nSeg, nLane, S_LEN, segOcc, xwPeds, SPOTS, HY }),
};
