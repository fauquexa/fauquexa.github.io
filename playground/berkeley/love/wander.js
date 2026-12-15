// A random walk over the life module's pedestrian graph (life.bin): no stairs, wide walks preferred, dead ends avoided.
// The couple is a low-passed follower of a "leader" that moves along the upcoming path, so corners come out as smooth curves.
// Ground heights come from the baked heights.bin and are refined by real raycasts on the path AHEAD, in idle time (never per frame).
import * as THREE from 'three';
import { clamp, angWrap } from './geo.js';

const F_STEPS = 1, F_GLADE = 16;
const SPEED = 1.1;

export async function loadGraph(base) {
  const buf = await fetch(new URL('../life/life.bin?v=1', base)).then((r) => { if (!r.ok) throw new Error('life.bin ' + r.status); return r.arrayBuffer(); });
  const hl = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const b0 = 4 + hl, TA = { int16: Int16Array, uint8: Uint8Array, int32: Int32Array, float32: Float32Array };
  const A = (k) => { const [dt, off, n] = H.arrays[k]; return new TA[dt](buf, b0 + off, n); };
  const NPTS = H.npts, pxz = A('pxz'), PX = new Float32Array(NPTS), PZ = new Float32Array(NPTS), PY = new Float32Array(NPTS);
  for (let i = 0; i < NPTS; i++) { PX[i] = pxz[2 * i] / H.scale; PZ[i] = pxz[2 * i + 1] / H.scale; }
  const pe = A('pedE'), pi = A('pedI'), nE = H.nPedE, nN = H.nPedN;
  const E = { p0: new Int32Array(nE), np: new Int32Array(nE), a: new Int32Array(nE), b: new Int32Array(nE), f: new Uint8Array(nE), w: new Float32Array(nE), len: new Float32Array(nE) };
  for (let e = 0; e < nE; e++) { E.p0[e] = pe[4 * e]; E.np[e] = pe[4 * e + 1]; E.a[e] = pe[4 * e + 2]; E.b[e] = pe[4 * e + 3]; E.f[e] = pi[4 * e]; E.w[e] = (pi[4 * e + 1] + pi[4 * e + 2]) / 10; }
  // baked ground heights (and the refined walk widths after the plaza cells), if the file matches
  try {
    const r = await fetch(new URL('../life/heights.bin?v=4', base));
    if (r.ok) {
      const h = new Int16Array(await r.arrayBuffer());
      let need = NPTS; for (const a of H.areas) need += a.nx * a.nz;
      for (let i = 0; i < NPTS && i < h.length; i++) PY[i] = h[i] / 100;
      if (h.length === need + 2 * nE) for (let e = 0, j = need; e < nE; e++, j += 2) E.w[e] = (h[j] + h[j + 1]) / 100;
    }
  } catch (e) { /* heights stay 0 and are sampled */ }
  for (let e = 0; e < nE; e++) { let l = 0; for (let i = 1; i < E.np[e]; i++) { const p = E.p0[e] + i; l += Math.hypot(PX[p] - PX[p - 1], PZ[p] - PZ[p - 1]); } E.len[e] = l; }
  // edges a headless sweep of the rendered map found to have no paving under them (lawn tracks, unmodelled ground): the couple never takes them
  E.bad = new Uint8Array(nE);
  try { const r = await fetch(new URL('./offpave.json?v=1', import.meta.url)); if (r.ok) { const j = await r.json(); if (j.nE === nE) for (const e of j.ids) E.bad[e] = 1; } } catch (err) { /* no list: every edge stays usable */ }
  const adj = Array.from({ length: nN }, () => []);                    // usable edges only (no stairs, no unpaved tracks)
  for (let e = 0; e < nE; e++) { if ((E.f[e] & F_STEPS) || E.bad[e]) continue; adj[E.a[e]].push(e); adj[E.b[e]].push(e); }
  const vs = A('vehS'), cell = 10, grid = new Map();                   // vehicle lane points on a coarse grid: "which side is the road"
  for (let s = 0; s < H.nLane; s++) for (let i = 0; i < vs[4 * s + 1]; i++) { const p = vs[4 * s] + i, k = Math.floor(PX[p] / cell) + ',' + Math.floor(PZ[p] / cell); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(p); }
  return { PX, PZ, PY, E, adj, nN, nE, grid, cell };
}

export class Walker {
  constructor(G, start) {
    this.G = G; this.x = 0; this.z = 0; this.y = 0; this.vx = 0; this.vz = 0; this.speed = 0; this.heading = 0;
    this.sideS = -1; this.sideT = -1; this.recent = [];
    this.px = []; this.pz = []; this.py = []; this.rx = []; this.rz = []; this.rd = []; this.cs = []; this.fix = []; this.pw = []; this.lw = 3; this.bx = []; this.bz = []; this.raw = []; this.hwr = []; this.hw = []; this.lhw = 1.5; this.cI = 0; this.aI = 0; this.paved = null; this.pstat = { n: 0, moved: 0, max: 0, unknown: 0 };
    this.s = 0; this.seg = 0; this.sampleI = 0; this.roadI = 0; this.node = -1; this.inDir = [0, 1]; this.fromEdge = -1;
    this.lx = this.lz = this.ly = 0; this.dx = 0; this.dz = 1; this.lrx = this.lrz = 0; this.lrd = 99;
    this.first(start);
    while (this.cs[this.cs.length - 1] - this.s < 90) this.extend();
    while (this.roadI < this.px.length) this.fillRoad(this.roadI++);
    this.leader(); this.x = this.lx; this.z = this.lz; this.y = this.ly;
    this.heading = Math.atan2(this.dx, this.dz);
  }
  first(start) {   // nearest usable, wide-enough edge point to the start position
    const { PX, PZ, E, nE } = this.G; let best = -1, bi = 0, bd = 1e18;
    for (let e = 0; e < nE; e++) {
      if ((E.f[e] & F_STEPS) || E.bad[e] || E.w[e] < 1.4 || E.len[e] < 12) continue;
      for (let i = 0; i < E.np[e]; i++) { const p = E.p0[e] + i, d = (PX[p] - start.x) ** 2 + (PZ[p] - start.z) ** 2; if (d < bd) { bd = d; best = e; bi = i; } }
    }
    this.addEdge(best, bi < E.np[best] / 2, bi);                       // walk towards the farther end
  }
  addEdge(e, forward, from = 0) {
    const { PX, PZ, PY, E } = this.G, p0 = E.p0[e], n = E.np[e], idx = [];
    if (forward) for (let i = from; i < n; i++) idx.push(p0 + i); else for (let i = Math.min(from, n - 1); i >= 0; i--) idx.push(p0 + i);
    for (const p of idx) {
      const L = this.px.length;
      if (L && Math.hypot(PX[p] - this.px[L - 1], PZ[p] - this.pz[L - 1]) < 0.3) continue;
      this.px.push(PX[p]); this.pz.push(PZ[p]); this.py.push(PY[p]); this.fix.push(0); this.pw.push(E.w[e]); this.bx.push(PX[p]); this.bz.push(PZ[p]); this.raw.push(NaN); this.hwr.push(NaN); this.hw.push(NaN);
      this.cs.push(L ? this.cs[L - 1] + Math.hypot(PX[p] - this.px[L - 1], PZ[p] - this.pz[L - 1]) : 0);
      this.rx.push(0); this.rz.push(0); this.rd.push(99);               // filled a few points per frame by fillRoad
    }
    this.node = forward ? E.b[e] : E.a[e]; this.fromEdge = e;
    const L = this.px.length; if (L > 1) { const dx = this.px[L - 1] - this.px[L - 2], dz = this.pz[L - 1] - this.pz[L - 2], l = Math.hypot(dx, dz) || 1; this.inDir = [dx / l, dz / l]; }
    this.recent.push(e); if (this.recent.length > 14) this.recent.shift();
  }
  fillRoad(i) {   // unit direction to, and distance of, the nearest vehicle lane point
    const x = this.px[i], z = this.pz[i], { PX, PZ, grid, cell } = this.G, cx = Math.floor(x / cell), cz = Math.floor(z / cell); let bd = 1e9, bx = 0, bz = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = grid.get((cx + i) + ',' + (cz + j)); if (a) for (const p of a) { const d = (PX[p] - x) ** 2 + (PZ[p] - z) ** 2; if (d < bd) { bd = d; bx = PX[p] - x; bz = PZ[p] - z; } } }
    const d = Math.sqrt(bd), l = d || 1; this.rx[i] = bx / l; this.rz[i] = bz / l; this.rd[i] = bd < 1e8 ? d : 99;
  }
  extend() {   // choose the next edge at the current node
    const { E, adj, PX, PZ } = this.G, cands = [];
    for (const e of adj[this.node]) {
      if (e === this.fromEdge && adj[this.node].length > 1) continue;
      const forward = E.a[e] === this.node, far = forward ? E.b[e] : E.a[e];
      let w = 0.4 + Math.min(E.w[e], 8) / 3;
      if (E.w[e] < 1.4) w *= 0.15;
      if (E.len[e] < 4) w *= 0.5;
      if (adj[far].length <= 1) w *= 0.03;                              // dead end: only when nothing else
      if (E.f[e] & F_GLADE) w *= 0.8;
      if (this.recent.includes(e)) w *= 0.15;
      const pa = E.p0[e] + (forward ? 0 : E.np[e] - 1), pb = E.p0[e] + (forward ? Math.min(2, E.np[e] - 1) : Math.max(0, E.np[e] - 3));
      const dx = PX[pb] - PX[pa], dz = PZ[pb] - PZ[pa], l = Math.hypot(dx, dz) || 1;
      w *= 0.4 + 0.6 * ((dx * this.inDir[0] + dz * this.inDir[1]) / l + 1) / 2;   // a little preference for going straight on
      cands.push([e, forward, w]);
    }
    if (!cands.length) { const e = this.fromEdge; this.addEdge(e, this.G.E.a[e] === this.node, this.G.E.a[e] === this.node ? 0 : this.G.E.np[e] - 1); return; }
    let tot = 0; for (const c of cands) tot += c[2];
    let r = Math.random() * tot, pick = cands[0]; for (const c of cands) { r -= c[2]; if (r <= 0) { pick = c; break; } }
    this.addEdge(pick[0], pick[1], pick[1] ? 0 : this.G.E.np[pick[0]] - 1);
  }
  leader() {
    const n = this.px.length; while (this.seg < n - 2 && this.cs[this.seg + 1] <= this.s) this.seg++;
    const i = this.seg, u = clamp((this.s - this.cs[i]) / Math.max(1e-6, this.cs[i + 1] - this.cs[i]), 0, 1);
    this.lx = this.px[i] + (this.px[i + 1] - this.px[i]) * u; this.lz = this.pz[i] + (this.pz[i + 1] - this.pz[i]) * u; this.ly = this.py[i] + (this.py[i + 1] - this.py[i]) * u;
    const dx = this.px[i + 1] - this.px[i], dz = this.pz[i + 1] - this.pz[i], l = Math.hypot(dx, dz) || 1; this.dx = dx / l; this.dz = dz / l;
    let lw = 99; for (let q = Math.max(0, i - 1); q <= Math.min(n - 1, i + 3); q++) lw = Math.min(lw, this.pw[q]);   // paving width here: the narrowest of the points around the leader
    this.lw = lw;
    let lh = 99; for (let q = Math.max(0, i - 1); q <= Math.min(n - 1, i + 3); q++) lh = Math.min(lh, isNaN(this.hw[q]) ? this.pw[q] * 0.5 : this.hw[q]);
    this.lhw = lh;                                                      // measured paving half-width around the corrected route here
    const j = u > 0.5 ? i + 1 : i; this.lrx = this.rx[j]; this.lrz = this.rz[j]; this.lrd = this.rd[j];
  }
  trim() {
    const k = this.seg - 20; if (k <= 0) return;
    this.px.splice(0, k); this.pz.splice(0, k); this.py.splice(0, k); this.rx.splice(0, k); this.rz.splice(0, k); this.rd.splice(0, k); this.fix.splice(0, k); this.pw.splice(0, k); this.bx.splice(0, k); this.bz.splice(0, k); this.raw.splice(0, k); this.hwr.splice(0, k); this.hw.splice(0, k); this.cI = Math.max(0, this.cI - k); this.aI = Math.max(0, this.aI - k);
    const o = this.cs[k]; this.cs.splice(0, k); for (let q = 0; q < this.cs.length; q++) this.cs[q] -= o;
    this.s -= o; this.seg -= k; this.sampleI = Math.max(0, this.sampleI - k); this.roadI = Math.max(0, this.roadI - k);
  }
  step(dt) {
    this.s += SPEED * dt;
    if (this.cs[this.cs.length - 1] - this.s < 110) this.extend();      // at most one edge per frame
    for (let c = 0; c < 4 && this.roadI < this.px.length; c++) this.fillRoad(this.roadI++);
    this.leader();
    if (this.seg > 80) this.trim();
    // the couple follows the leader with a lag: smooth curves round every corner
    const k = Math.min(1, dt * 1.6), px = this.x, pz = this.z;
    this.x += (this.lx - this.x) * k; this.z += (this.lz - this.z) * k; this.y += (this.ly - this.y) * Math.min(1, dt * 4);
    const vx = (this.x - px) / Math.max(dt, 1e-4), vz = (this.z - pz) / Math.max(dt, 1e-4), kv = Math.min(1, dt * 6);
    this.vx += (vx - this.vx) * kv; this.vz += (vz - this.vz) * kv; this.speed = Math.hypot(this.vx, this.vz);
    if (this.speed > 0.25) { const d = angWrap(Math.atan2(this.vx, this.vz) - this.heading), m = 3 * dt; this.heading += clamp(d, -m, m); }
    // Alain on the road side whenever a road is near (default: on the left of travel)
    const rx = Math.cos(this.heading), rz = -Math.sin(this.heading);   // the couple's right
    if (this.lrd < 9) { const dot = this.lrx * rx + this.lrz * rz; if (Math.abs(dot) > 0.5) this.sideT = dot > 0 ? 1 : -1; } else if (this.lrd > 14) this.sideT = -1;
    this.sideS += (this.sideT - this.sideS) * Math.min(1, dt * 0.8);
  }
  // ---- keep the route on the DRAWN paving (not just the graph polyline): probe the rendered surface under each route point
  // (idle time, a few points per slot, ahead of the leader only), centre the point on the paving across the path, smooth the
  // shifts along the route, and record the measured paving half-width. this.paved(x, z, y) -> true on paving, false on lawn/planting/terrain.
  nrm(i) {   // unit right-hand normal of the route's base line at point i
    const n = this.bx.length, a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const dx = this.bx[b] - this.bx[a], dz = this.bz[b] - this.bz[a], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l];
  }
  probe(i) {
    const [rx, rz] = this.nrm(i), x = this.bx[i], z = this.bz[i], y = this.py[i], STEP = 0.4, CAP = 3.6;
    const pav = (u) => this.paved(x + rx * u, z + rz * u, y);
    let seed = null;
    if (pav(0)) seed = 0; else for (let k = 1; k <= 15 && seed === null; k++) { if (pav(STEP * k)) seed = STEP * k; else if (pav(-STEP * k)) seed = -STEP * k; }
    if (seed === null) { this.raw[i] = 0; this.hwr[i] = NaN; this.pstat.unknown++; return; }
    let uR = seed, uL = seed;
    while (uR + STEP <= CAP && pav(uR + STEP)) uR += STEP;
    while (uL - STEP >= -CAP && pav(uL - STEP)) uL -= STEP;
    let c = (uL + uR) / 2; if (uR >= CAP - 1e-6 && uL <= -CAP + 1e-6) c = 0;
    this.raw[i] = clamp(c, -4, 4); this.hwr[i] = (uR - uL) / 2 + 0.2;
  }
  applyTo(k) {   // final (smoothed) positions for points aI..k, whose neighbours are all probed
    for (let j = this.aI; j <= k; j++) {
      let sum = 0, cnt = 0, hw = 99;
      for (let q = Math.max(0, j - 2); q <= Math.min(this.cI - 1, j + 2); q++) if (!isNaN(this.raw[q])) { sum += this.raw[q]; cnt++; if (!isNaN(this.hwr[q])) hw = Math.min(hw, this.hwr[q]); }
      const S = cnt ? sum / cnt : 0, [rx, rz] = this.nrm(j);
      this.px[j] = this.bx[j] + rx * S; this.pz[j] = this.bz[j] + rz * S; this.hw[j] = hw < 99 ? hw : NaN;
      this.pstat.n++; if (Math.abs(S) > 0.3) this.pstat.moved++; if (Math.abs(S) > this.pstat.max) this.pstat.max = Math.abs(S);
      this.aI = j + 1;
    }
  }
  correctSome(budget) {
    if (!this.paved) return 0;
    let done = 0;
    while (done < budget) {
      const i = this.cI; if (i >= this.bx.length - 3 || this.cs[i] - this.s > 100) break;
      this.probe(i); this.cI++; done++;
      this.applyTo(this.cI - 3);
    }
    return done;
  }
  // refine ground heights on the path ahead with real raycasts, a few per idle slot
  refineSome(groundAt, budget) {
    let i = Math.max(this.sampleI, this.seg); const n = this.px.length;
    for (let c = 0; c < budget && i < n && this.cs[i] - this.s < 70; c++, i++) if (!this.fix[i]) { this.py[i] = groundAt(this.px[i], this.pz[i], this.py[i]); this.fix[i] = 1; }
    this.sampleI = i;
  }
}

// a tester for "is the rendered ground at (x, z) paving?": same rules as life.js' surface tester (terrain layer and soft materials are not paving)
export function makePaved(B, extraRoots = () => []) {
  const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), org = new THREE.Vector3(), boxes = new Map(), list = [];
  const SOFT = /lawn|grass|turf|mulch|bed|soil|planting|shrub|wood_floor|woodland|hedge|leaf|foliage/i;
  const boxOf = (root) => { let b = boxes.get(root.uuid); if (!b) { root.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(root); boxes.set(root.uuid, b); } return b; };
  return (x, z, y) => {
    list.length = 0;
    for (const r of [B.layers.terrain, B.layers.site, ...extraRoots()]) { const b = boxOf(r); if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z) list.push(r); }
    org.set(x, y + 1.0, z); rc.set(org, down); rc.far = 2.5;
    for (const hh of rc.intersectObjects(list, true)) {
      if (hh.face && hh.face.normal.y < 0.3) continue;
      for (let p = hh.object; p; p = p.parent) if (p === B.layers.terrain) return false;
      const nm = (hh.object.name || '') + ' ' + ((hh.object.material && hh.object.material.name) || '');
      return !SOFT.test(nm);
    }
    return false;
  };
}
// switch the paving correction on for a walker: probes run in idle time, a few points per slot
export function usePaving(walker, B, extraRoots) {
  walker.paved = makePaved(B, extraRoots);
  const idle = window.requestIdleCallback || ((f) => setTimeout(() => f({ timeRemaining: () => 4 }), 40));
  const loop = (dl) => { let n = 0; while (n++ < 6 && dl.timeRemaining() > 3) if (!walker.correctSome(1)) break; if (!walker.dead) idle(loop); };
  idle(loop);
}
