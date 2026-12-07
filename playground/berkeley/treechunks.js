// Spatial chunks for the big tree meshes (load-time perf). trees.glb is nine merged meshes whose triangles are shuffled, so each
// one covers the whole campus: one 20-50 MB upload (a 0.4-1.2 s task) and no frustum culling. chunkTreeMeshes() splits every
// big mesh of a loaded (welded, not yet unwelded) GLB into ~20 k-triangle pieces by area, in 8 ms slices, so each piece
// uploads in a few ms and the far ones are culled.
// Trees stay whole: a triangle goes where its connected piece goes (vertices closer than 1/40 m are one point, the same weld
// as landmarks/trees/model.js splitTrees, on the same Float32 world positions), and a piece goes by the centre of its box.
// So the clearTrees() modules, which rebuild trees mesh by mesh with that same weld, see exactly the pieces they always saw.
// Not exactly: a crown piece and its trunk can land in different chunks, which splitTrees copes with (it pairs pieces across
// meshes by distance). The triangle order inside a chunk is the original order.
// Skipped with ?nochunk=1 (output/gen/check_map.py uses that, since its tree dump reads the nine original meshes).
import * as THREE from 'three';

const WELD = 40;
export const stats = { worst: 0 };   // longest stretch between two yields (ms)
export const CHUNK_TRIS = 20000;            // aim: about this many triangles per chunk
const MIN_SPLIT = 30000;                    // a mesh with fewer triangles stays whole

export const chunkingOn = () => !/[?&]nochunk=1/.test((globalThis.location && location.search) || '');

// parts: [{ mesh, chunks: [Mesh] }]; the original meshes are removed from their parents, the chunks added (hidden)
export async function chunkTreeMeshes(root, yieldFn) {
  const list = [];
  root.updateMatrixWorld(true);
  root.traverse((m) => { if (m.isMesh && !m.isInstancedMesh && m.geometry && m.geometry.index && m.geometry.attributes.position.itemSize === 3) list.push(m); });
  const out = [];
  let ts = performance.now();
  const slice = async () => { const d = performance.now() - ts; if (d > stats.worst) stats.worst = d; if (d > 8) { await yieldFn(); ts = performance.now(); } };
  for (const m of list) {
    const g = m.geometry, pos = g.attributes.position, idx = g.index.array, nV = pos.count, nT = (idx.length / 3) | 0;
    if (nT < MIN_SPLIT) { out.push(m); continue; }
    const mw = m.matrixWorld.elements, pa = pos.array;
    // world positions as Float32 (as splitTrees has them), quantised for the weld
    const qx = new Int32Array(nV), qy = new Int32Array(nV), qz = new Int32Array(nV), W = new Float32Array(3);
    const wx = new Float32Array(nV), wz = new Float32Array(nV);
    for (let i = 0; i < nV; i++) {
      const x = pa[3 * i], y = pa[3 * i + 1], z = pa[3 * i + 2];
      W[0] = mw[0] * x + mw[4] * y + mw[8] * z + mw[12]; W[1] = mw[1] * x + mw[5] * y + mw[9] * z + mw[13]; W[2] = mw[2] * x + mw[6] * y + mw[10] * z + mw[14];
      qx[i] = Math.round(W[0] * WELD); qy[i] = Math.round(W[1] * WELD); qz[i] = Math.round(W[2] * WELD); wx[i] = W[0]; wz[i] = W[2];
      if ((i & 32767) === 32767) await slice();
    }
    const par = new Int32Array(nV);
    for (let i = 0; i < nV; i++) par[i] = i;
    const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    let size = 1; while (size < nV * 2) size <<= 1;
    const mask = size - 1, table = new Int32Array(size).fill(-1);
    for (let i = 0; i < nV; i++) {
      let h = (Math.imul(qx[i], 73856093) ^ Math.imul(qy[i], 19349663) ^ Math.imul(qz[i], 83492791)) & mask;
      for (;;) {
        const o = table[h];
        if (o < 0) { table[h] = i; break; }
        if (qx[o] === qx[i] && qy[o] === qy[i] && qz[o] === qz[i]) { par[find(i)] = find(o); break; }
        h = (h + 1) & mask;
      }
      if ((i & 32767) === 32767) await slice();
    }
    for (let t = 0; t < nT; t++) {
      const a = idx[3 * t]; par[find(idx[3 * t + 1])] = find(a); par[find(idx[3 * t + 2])] = find(a);
      if ((t & 32767) === 32767) await slice();
    }
    // box of each piece (x, z), then its cell
    const nx0 = new Float32Array(nV).fill(Infinity), nx1 = new Float32Array(nV).fill(-Infinity), nz0 = new Float32Array(nV).fill(Infinity), nz1 = new Float32Array(nV).fill(-Infinity);
    const root_ = new Int32Array(nT);
    for (let t = 0; t < nT; t++) {
      const r = find(idx[3 * t]); root_[t] = r;
      for (let k = 0; k < 3; k++) {
        const i = idx[3 * t + k];
        if (wx[i] < nx0[r]) nx0[r] = wx[i]; if (wx[i] > nx1[r]) nx1[r] = wx[i];
        if (wz[i] < nz0[r]) nz0[r] = wz[i]; if (wz[i] > nz1[r]) nz1[r] = wz[i];
      }
      if ((t & 32767) === 32767) await slice();
    }
    let X0 = Infinity, X1 = -Infinity, Z0 = Infinity, Z1 = -Infinity;
    for (let t = 0; t < nT; t++) {
      const r = root_[t], cx = (nx0[r] + nx1[r]) / 2, cz = (nz0[r] + nz1[r]) / 2;
      if (cx < X0) X0 = cx; if (cx > X1) X1 = cx; if (cz < Z0) Z0 = cz; if (cz > Z1) Z1 = cz;
    }
    const n = Math.max(1, Math.ceil(Math.sqrt(nT / CHUNK_TRIS))), sx = (X1 - X0) / n + 1e-3, sz = (Z1 - Z0) / n + 1e-3;
    const cellOf = new Int32Array(nT), counts = new Int32Array(n * n);
    for (let t = 0; t < nT; t++) {
      const r = root_[t], ix = Math.min(n - 1, Math.floor(((nx0[r] + nx1[r]) / 2 - X0) / sx)), iz = Math.min(n - 1, Math.floor(((nz0[r] + nz1[r]) / 2 - Z0) / sz));
      cellOf[t] = ix * n + iz; counts[ix * n + iz]++;
    }
    await slice();
    const attrs = Object.keys(g.attributes).filter((k) => !g.attributes[k].isInterleavedBufferAttribute);
    const remap = new Int32Array(nV);
    for (let c = 0; c < n * n; c++) {
      if (!counts[c]) continue;
      remap.fill(-1);
      const tris = new Int32Array(counts[c]); let nt = 0, nv = 0;
      for (let t = 0; t < nT; t++) if (cellOf[t] === c) tris[nt++] = t;
      const ni = new Uint32Array(nt * 3);
      for (let k = 0; k < nt; k++) for (let j = 0; j < 3; j++) { const v = idx[3 * tris[k] + j]; if (remap[v] < 0) remap[v] = nv++; ni[3 * k + j] = remap[v]; }
      const cg = new THREE.BufferGeometry();
      for (const name of attrs) {
        const a = g.attributes[name], s = a.itemSize, src = a.array, dst = new src.constructor(nv * s);
        for (let v = 0; v < nV; v++) { const r = remap[v]; if (r >= 0) for (let q = 0; q < s; q++) dst[r * s + q] = src[v * s + q]; }
        cg.setAttribute(name, new THREE.BufferAttribute(dst, s, a.normalized));
      }
      cg.setIndex(new THREE.BufferAttribute(ni, 1));
      cg.userData = { ...g.userData };
      cg.computeBoundingBox(); cg.computeBoundingSphere();
      const cm = new THREE.Mesh(cg, m.material);
      cm.name = m.name; cm.position.copy(m.position); cm.quaternion.copy(m.quaternion); cm.scale.copy(m.scale);
      cm.userData = { ...m.userData }; cm.visible = false;
      out.push(cm);
      m.parent.add(cm);
      await slice();
    }
    m.parent.remove(m); g.dispose();
    await yieldFn(); ts = performance.now();
  }
  return out;
}
