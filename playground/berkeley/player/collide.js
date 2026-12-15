// Fast, allocation-free ray queries against the static campus (terrain, roads/paths/stairs, building zones and the
// hand-built landmarks' day models) for the player: ground height, walls and the camera's line of sight.
//
// The map's own walk sampler (Raycaster.intersectObjects over every nearby group, recursive, all hits sorted) costs
// 1-3 ms per call on the full map and allocates every hit, mostly because it walks large instanced groups (trees,
// benches, lamps) and landmark groups whose box covers the whole campus. Here every static, non-instanced mesh is
// indexed once in a 24 m grid by its world box; a ray tests only the meshes of the cells it crosses, and each mesh
// through its three-mesh-bvh tree (shapecast with our own ray/box and ray/triangle tests, so no objects are created).

const CELL = 24, GX0 = -1000, GZ0 = -700, NX = 84, NZ = 60;     // covers x -1000..1016, z -700..740
const BIG = 1200;                                               // a mesh over more cells than this (~830 m square) is tested everywhere

export function createCollider() {
  const M = [];               // { mesh, geo (its geometry or one of its collision proxies), bvh, inv: Float64Array(12), rot: Float64Array(9), box: [x0,y0,z0,x1,y1,z1], dbl }
  let cellSt = null, cellIx = null, big = [], stamp = null, query = 0, ready = false;
  // ray state (module scratch)
  let ox = 0, oy = 0, oz = 0, dx = 0, dy = 0, dz = 0, lx = 0, ly = 0, lz = 0, ldx = 0, ldy = 0, ldz = 0, ix = 0, iy = 0, iz = 0;
  let best = 0, mode = 0, dbl = false, hit = -1, curRot = null;
  const out = { t: Infinity, nx: 0, ny: 1, nz: 0, mesh: null };
  let nbx = 0, nby = 0, nbz = 0;
  let nCasts = 0, nMesh = 0, useFast = true;

  function slab(minx, miny, minz, maxx, maxy, maxz) {      // entry distance of the local ray into a box, or Infinity
    let t0 = 0, t1 = best;
    if (ldx !== 0) { let a = (minx - lx) * ix, b = (maxx - lx) * ix; if (a > b) { const c = a; a = b; b = c; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
    else if (lx < minx || lx > maxx) return Infinity;
    if (ldy !== 0) { let a = (miny - ly) * iy, b = (maxy - ly) * iy; if (a > b) { const c = a; a = b; b = c; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
    else if (ly < miny || ly > maxy) return Infinity;
    if (ldz !== 0) { let a = (minz - lz) * iz, b = (maxz - lz) * iz; if (a > b) { const c = a; a = b; b = c; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
    else if (lz < minz || lz > maxz) return Infinity;
    return t0 <= t1 ? t0 : Infinity;
  }
  const cb = {
    intersectsBounds(box) { return slab(box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z) < Infinity ? 1 : 0; },
    boundsTraverseOrder(box) { return slab(box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z); },
    intersectsTriangle(tri) {
      const a = tri.a, b = tri.b, c = tri.c;
      triTest(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      return false;
    },
  };
  // Moller-Trumbore in the mesh's local frame (t is the same as in world units: the map is affine)
  function triTest(ax, ay, az, bx, by, bz, cx, cy, cz) {
    {
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const px = ldy * e2z - ldz * e2y, py = ldz * e2x - ldx * e2z, pz = ldx * e2y - ldy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (det > -1e-12 && det < 1e-12) return false;
      const inv = 1 / det, tx = lx - ax, ty = ly - ay, tz = lz - az;
      const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) return false;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
      const v = (ldx * qx + ldy * qy + ldz * qz) * inv; if (v < 0 || u + v > 1) return false;
      const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t < 0 || t >= best) return false;
      // face normal (winding: three's front face is counter-clockwise), to world
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const front = nx * ldx + ny * ldy + nz * ldz < 0;
      if (!front && !dbl) return false;
      const R = curRot;
      let wx = R[0] * nx + R[1] * ny + R[2] * nz, wy = R[3] * nx + R[4] * ny + R[5] * nz, wz = R[6] * nx + R[7] * ny + R[8] * nz;
      const l = Math.hypot(wx, wy, wz) || 1; wx /= l; wy /= l; wz /= l;
      if (!front) { wx = -wx; wy = -wy; wz = -wz; }
      if (mode === 1 && wy < 0.35) return false;                     // ground: walkable, upward faces
      if (mode === 2 && (wy > 0.52 || wy < -0.52)) return false;     // walls: steep faces
      best = t; nbx = wx; nby = wy; nbz = wz; hit = 1;
      return true;
    }
  }

  // Our own walk over three-mesh-bvh's packed node buffers (32-byte nodes: 6 float bounds, then either a leaf's
  // triangle offset (uint32) + count (uint16) + 0xFFFF flag, or the right child's index in uint32 words + split axis;
  // the left child follows its parent). Near child first, pruned by the best hit so far. Same result as shapecast
  // without its per-call setup (which dominated: ~1 us per mesh, 60-80 meshes per ray on the campus).
  const STACK = new Int32Array(128);
  function fastMesh(m) {
    const P = m.pos, ps = m.pstride, po = m.poff, I = m.idx, ind = m.ind;
    for (let r = 0; r < m.roots.length; r++) {
      const R = m.roots[r], f = R.f, u32 = R.u32, u16 = R.u16;
      let sp = 0;
      STACK[sp++] = 0;
      while (sp > 0) {
        const n = STACK[--sp];
        if (slab(f[n], f[n + 1], f[n + 2], f[n + 3], f[n + 4], f[n + 5]) === Infinity) continue;
        if (u16[2 * n + 15] === 0xFFFF) {
          const off = u32[n + 6], cnt = u16[2 * n + 14];
          for (let t = off, e = off + cnt; t < e; t++) {
            const tt = ind ? ind[t] : t;
            const i0 = I[3 * tt] * ps + po, i1 = I[3 * tt + 1] * ps + po, i2 = I[3 * tt + 2] * ps + po;
            triTest(P[i0], P[i0 + 1], P[i0 + 2], P[i1], P[i1 + 1], P[i1 + 2], P[i2], P[i2 + 1], P[i2 + 2]);
          }
          continue;
        }
        const L = n + 8, Rn = u32[n + 6];
        const tl = slab(f[L], f[L + 1], f[L + 2], f[L + 3], f[L + 4], f[L + 5]);
        const tr = slab(f[Rn], f[Rn + 1], f[Rn + 2], f[Rn + 3], f[Rn + 4], f[Rn + 5]);
        if (sp > 124) { m.fast = false; return; }       // never on real trees (depth < 40); fall back to shapecast
        // push the farther first so the nearer is visited first
        if (tl <= tr) { if (tr !== Infinity) STACK[sp++] = Rn; if (tl !== Infinity) STACK[sp++] = L; }
        else { if (tl !== Infinity) STACK[sp++] = L; if (tr !== Infinity) STACK[sp++] = Rn; }
      }
    }
  }
  // the packed buffers and vertex arrays of a mesh's BVH (refreshed if the geometry's tree is ever rebuilt)
  function prepFast(m) {
    const g = m.geo, bvh = g.boundsTree, pa = g.attributes.position;
    m.bvh = bvh; m.fast = false;
    if (!bvh || !bvh._roots || !g.index) return;
    const arr = pa.isInterleavedBufferAttribute ? pa.data.array : pa.array;
    if (!(arr instanceof Float32Array) || pa.normalized) return;     // quantized positions: shapecast handles them
    m.pos = arr; m.pstride = pa.isInterleavedBufferAttribute ? pa.data.stride : pa.itemSize; m.poff = pa.isInterleavedBufferAttribute ? pa.offset : 0;
    m.idx = g.index.array; m.ind = bvh._indirectBuffer || null;
    m.roots = bvh._roots.map((b) => ({ f: new Float32Array(b), u32: new Uint32Array(b), u16: new Uint16Array(b) }));
    m.fast = true;
  }

  function testMesh(k) {
    const m = M[k], b = m.box;
    // world box against the world ray (cheap reject)
    {
      let t0 = 0, t1 = best;
      for (let ax = 0; ax < 3; ax++) {
        const o = ax === 0 ? ox : ax === 1 ? oy : oz, d = ax === 0 ? dx : ax === 1 ? dy : dz, mn = b[ax], mx = b[ax + 3];
        if (d === 0) { if (o < mn || o > mx) return; continue; }
        let a = (mn - o) / d, c = (mx - o) / d; if (a > c) { const s = a; a = c; c = s; }
        if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return;
      }
    }
    nMesh++;
    const I = m.inv;
    lx = I[0] * ox + I[1] * oy + I[2] * oz + I[3]; ly = I[4] * ox + I[5] * oy + I[6] * oz + I[7]; lz = I[8] * ox + I[9] * oy + I[10] * oz + I[11];
    ldx = I[0] * dx + I[1] * dy + I[2] * dz; ldy = I[4] * dx + I[5] * dy + I[6] * dz; ldz = I[8] * dx + I[9] * dy + I[10] * dz;
    ix = ldx !== 0 ? 1 / ldx : 0; iy = ldy !== 0 ? 1 / ldy : 0; iz = ldz !== 0 ? 1 / ldz : 0;
    dbl = m.dbl; curRot = m.rot; hit = -1;
    if (m.geo.boundsTree !== m.bvh) prepFast(m);
    if (m.fast && useFast) fastMesh(m);
    if ((!m.fast || !useFast) && m.bvh) m.bvh.shapecast(cb);
    if (hit > 0) out.mesh = m.mesh;
  }

  // first hit along (dx, dy, dz) (unit) from (x, y, z) within far; mode 0 any face facing the ray, 1 walkable ground,
  // 2 walls. Returns the distance (Infinity if none); the normal is in .nx .ny .nz.
  function cast(x, y, z, ddx, ddy, ddz, far, md) {
    ox = x; oy = y; oz = z; dx = ddx; dy = ddy; dz = ddz; best = far; mode = md; out.mesh = null;
    const startBest = far;
    if (!ready) { out.t = Infinity; return Infinity; }
    query++; nCasts++;
    for (let i = 0; i < big.length; i++) testMesh(big[i]);
    const x1 = x + ddx * far, z1 = z + ddz * far;
    let c0 = Math.floor((Math.min(x, x1) - GX0) / CELL), c1 = Math.floor((Math.max(x, x1) - GX0) / CELL);
    let r0 = Math.floor((Math.min(z, z1) - GZ0) / CELL), r1 = Math.floor((Math.max(z, z1) - GZ0) / CELL);
    if (c0 < 0) c0 = 0; if (r0 < 0) r0 = 0; if (c1 >= NX) c1 = NX - 1; if (r1 >= NZ) r1 = NZ - 1;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const cell = r * NX + c;
      for (let j = cellSt[cell]; j < cellSt[cell + 1]; j++) {
        const k = cellIx[j];
        if (stamp[k] === query) continue;
        stamp[k] = query;
        testMesh(k);
      }
    }
    if (best < startBest) { out.t = best; out.nx = nbx; out.ny = nby; out.nz = nbz; return best; }
    out.t = Infinity; return Infinity;
  }
  // walkable ground below (x, fromY, z) within maxDrop: its height, or -Infinity
  function ground(x, fromY, z, maxDrop) {
    const t = cast(x, fromY, z, 0, -1, 0, maxDrop, 1);
    return t < Infinity ? fromY - t : -Infinity;
  }

  // index every static mesh under the roots (time-sliced: yields to the caller's `pause` every ~8 ms)
  async function build(roots, pause, skip) {
    const t0 = performance.now();
    const list = [];
    for (const root of roots) {
      if (!root) continue;
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry || !o.geometry.attributes.position) return;
        for (let p = o; p; p = p.parent) if (p.userData && p.userData.noCollide) return;   // flagged decor (or inside a flagged group)
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        if (mats.some((mm) => mm && /foliage|leaf|leaves|canopy|water/i.test(mm.name || ''))) return;
        if (skip && skip(o)) return;
        list.push(o);
      });
    }
    let slice = performance.now(), nBuilt = 0, slowBuild = 0;
    const v = new (list[0] ? list[0].matrixWorld.constructor : Object)();
    for (const o of list) {
      // big meshes carry the map's collision proxies (pieces of the index with their own BVH, built in a worker or in
      // slices at load): use those rather than building one more tree on the render geometry
      const px = o.userData && o.userData.collProxies;
      const geos = px && px.length ? px.map((q) => q.geometry) : [o.geometry];
      v.copy(o.matrixWorld).invert();
      const e = v.elements, w = o.matrixWorld.elements;
      const inv = new Float64Array([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]);
      const rot = new Float64Array([w[0], w[4], w[8], w[1], w[5], w[9], w[2], w[6], w[10]]);
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const dbl = mats.some((mm) => mm && mm.side !== 0);
      for (const g of geos) {
        if (!g.boundsTree) {
          if (!g.computeBoundsTree) continue;
          const tb = performance.now();
          g.computeBoundsTree();
          nBuilt++; slowBuild = Math.max(slowBuild, performance.now() - tb);
          if (pause) { await pause(); slice = performance.now(); }
        }
        // world box of the tree's root bounds (a proxy covers only part of the shared positions)
        let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
        for (const buf of g.boundsTree._roots) {
          const f = new Float32Array(buf, 0, 6);
          x0 = Math.min(x0, f[0]); y0 = Math.min(y0, f[1]); z0 = Math.min(z0, f[2]); x1 = Math.max(x1, f[3]); y1 = Math.max(y1, f[4]); z1 = Math.max(z1, f[5]);
        }
        if (!(x1 >= x0)) continue;
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2;
        const wx = w[0] * cx + w[4] * cy + w[8] * cz + w[12], wy = w[1] * cx + w[5] * cy + w[9] * cz + w[13], wz = w[2] * cx + w[6] * cy + w[10] * cz + w[14];
        const ex = Math.abs(w[0]) * hx + Math.abs(w[4]) * hy + Math.abs(w[8]) * hz, ey = Math.abs(w[1]) * hx + Math.abs(w[5]) * hy + Math.abs(w[9]) * hz, ez = Math.abs(w[2]) * hx + Math.abs(w[6]) * hy + Math.abs(w[10]) * hz;
        if (!isFinite(wx + wy + wz + ex + ey + ez)) continue;
        M.push({ mesh: o, geo: g, bvh: g.boundsTree, inv, rot, box: [wx - ex - 0.01, wy - ey - 0.01, wz - ez - 0.01, wx + ex + 0.01, wy + ey + 0.01, wz + ez + 0.01], dbl });
        prepFast(M[M.length - 1]);
      }
      if (pause && performance.now() - slice > 8) { await pause(); slice = performance.now(); }
    }
    // grid
    const lists = Array.from({ length: NX * NZ }, () => []);
    big = [];
    for (let k = 0; k < M.length; k++) {
      const b = M[k].box;
      const c0 = Math.max(0, Math.floor((b[0] - GX0) / CELL)), c1 = Math.min(NX - 1, Math.floor((b[3] - GX0) / CELL));
      const r0 = Math.max(0, Math.floor((b[2] - GZ0) / CELL)), r1 = Math.min(NZ - 1, Math.floor((b[5] - GZ0) / CELL));
      if (c1 < c0 || r1 < r0) continue;
      if ((c1 - c0 + 1) * (r1 - r0 + 1) > BIG) { big.push(k); continue; }
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) lists[r * NX + c].push(k);
      if (pause && performance.now() - slice > 8) { await pause(); slice = performance.now(); }
    }
    cellSt = new Int32Array(NX * NZ + 1);
    for (let i = 0; i < NX * NZ; i++) cellSt[i + 1] = cellSt[i] + lists[i].length;
    cellIx = new Int32Array(cellSt[NX * NZ]);
    for (let i = 0, j = 0; i < NX * NZ; i++) for (const k of lists[i]) cellIx[j++] = k;
    stamp = new Uint32Array(M.length);
    ready = true;
    return { meshes: M.length, big: big.length, ms: Math.round(performance.now() - t0), treesBuilt: nBuilt, slowestTreeMs: Math.round(slowBuild) };
  }

  return { cast, ground, build, out, get ready() { return ready; }, get count() { return M.length; }, get big() { return big.length; }, get casts() { return nCasts; }, get meshTests() { return nMesh; }, setFast(v) { useFast = !!v; }, get fastMeshes() { return M.filter((m) => m.fast).length; } };
}
