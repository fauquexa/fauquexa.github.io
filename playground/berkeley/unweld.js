// Companion of output/gen/meshopt_pack.py (PERF.md item 12). The packer stores a triangle-soup mesh (one vertex per triangle
// corner, index 0,1,2,...) as its unique vertices plus an index, which is what makes the download small; the primitive carries
// glTF extras {"unweld": 1}, which GLTFLoader exposes as geometry.userData.unweld. unweldMeshes() expands such a mesh again
// to exactly the vertex stream and the identity index it had before packing, so the map shades it flat (computeVertexNormals
// on the soup) and the modules that edit `geometry.index` see what they always saw.
import { BufferAttribute } from 'three';

export function unweldGeometry(g) {
  const idx = g.index;
  if (!idx) return;
  const ia = idx.array, n = ia.length;
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name];
    if (a.isInterleavedBufferAttribute) continue;
    const s = a.itemSize, src = a.array, dst = new src.constructor(n * s);
    if (s === 3) for (let i = 0, o = 0; i < n; i++, o += 3) { const k = ia[i] * 3; dst[o] = src[k]; dst[o + 1] = src[k + 1]; dst[o + 2] = src[k + 2]; }
    else if (s === 2) for (let i = 0, o = 0; i < n; i++, o += 2) { const k = ia[i] * 2; dst[o] = src[k]; dst[o + 1] = src[k + 1]; }
    else for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) dst[i * s + c] = src[ia[i] * s + c];
    g.setAttribute(name, new BufferAttribute(dst, s, a.normalized));
  }
  const id = new Uint32Array(n);
  for (let i = 0; i < n; i++) id[i] = i;
  g.setIndex(new BufferAttribute(id, 1));
  g.userData.unweld = 0;
}

// every flagged mesh under root (a loaded GLB's scene); call right after GLTFLoader, before anything reads the geometry
export function unweldMeshes(root) {
  root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.userData && o.geometry.userData.unweld) unweldGeometry(o.geometry); });
}
