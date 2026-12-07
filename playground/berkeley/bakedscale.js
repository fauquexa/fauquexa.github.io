// One north-south scale for the whole map.
// The baked campus GLBs (terrain, old buildings, roads, props, trees) were generated with 111320 m per degree of latitude
// for z, while everything hand-built (landmark models, grounds, streets, creek, statues: all from OpenStreetMap) uses
// 110574, the value of ll2xz in app.js and lab.html. So every baked z was 0.68 % too large: 1 m at z = 150, 2.7 m at
// z = 400. The baked layers are brought onto the hand-built scale once, as they load, by rewriting their vertices, so a
// model that reads raw baked positions sees the same coordinates as one that uses world positions.
export const BAKED_Z = 110574 / 111320;

// The campus GLBs are normally already on this scale: output/gen/bake_z.py (and bake_trees.py, merge_zones.py) rewrite them
// offline and stamp them with the glTF scene extra `zBaked`, which GLTFLoader puts in gltf.scene.userData. unstretchBaked
// then returns at once. An unstamped GLB (an old file, or a new bake that forgot the stamp) is still rewritten here, so a
// file is never scaled twice and never missed.
export function isBaked(root) { return !!(root && root.userData && root.userData.zBaked); }

function unstretchMesh(m) {
  const g = m.geometry, p = g.attributes.position, n = g.attributes.normal;
  if (p.isInterleavedBufferAttribute || p.itemSize !== 3) {          // generic path (not used by the campus GLBs)
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * BAKED_Z);
  } else {
    const a = p.array;                                                // straight over the typed array: 5-10x faster than getZ/setZ
    for (let i = 2; i < a.length; i += 3) a[i] *= BAKED_Z;
  }
  p.needsUpdate = true;
  if (n) {      // normals of a z-scaled surface: (nx, ny, nz / s), renormalised
    for (let i = 0; i < n.count; i++) {
      const x = n.getX(i), y = n.getY(i), z = n.getZ(i) / BAKED_Z, l = Math.hypot(x, y, z) || 1;
      n.setXYZ(i, x / l, y / l, z / l);
    }
    n.needsUpdate = true;
  }
  if (m.isInstancedMesh) {
    const e = m.instanceMatrix.array;
    for (let i = 0; i < m.count; i++) e[16 * i + 14] *= BAKED_Z;      // instance positions
    m.instanceMatrix.needsUpdate = true;
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
}

// rewrite every mesh under root (identity transforms, as exported) from the baked scale to the map's scale
export function unstretchBaked(root) {
  if (isBaked(root)) return;
  root.traverse((m) => { if (m.isMesh) unstretchMesh(m); });
}

// the same, one mesh per turn of the event loop (for a big unstamped file such as trees.glb), so no single task is long
export async function unstretchBakedAsync(root, yieldFn = () => new Promise((r) => setTimeout(r, 0))) {
  if (isBaked(root)) return;
  const list = [];
  root.traverse((m) => { if (m.isMesh) list.push(m); });
  for (const m of list) { unstretchMesh(m); await yieldFn(); }
}

// Positions some modules took from the baked GLBs themselves (not from OpenStreetMap) are converted once on import:
// KILL lists are trunk bases of baked trees, [x, z] pairs.
const fixed = new WeakSet();
export function fixModuleBakedCoords(mod) {
  if (!mod || !Array.isArray(mod.KILL) || fixed.has(mod.KILL)) return;
  for (const p of mod.KILL) p[1] *= BAKED_Z;
  fixed.add(mod.KILL);
}

// the manifest's building positions and bounds come from the bake too
export function unstretchManifest(manifest) {
  for (const b of manifest.buildings || []) b.z *= BAKED_Z;
  const bb = manifest.bbox_xz;
  if (bb) { bb.zmin *= BAKED_Z; bb.zmax *= BAKED_Z; }
  return manifest;
}
