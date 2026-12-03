// Depth bias for surfaces that sit exactly in the plane of another (trim flush with a wall, a decal on a roof, paving at the
// level of the terrain). Geometry cannot be moved there without changing the building, so the front surface gets a small
// polygon offset instead: the renderer then always draws it over the one behind it, at any distance.
// ranks: { meshName: n }, n >= 1; a mesh with a higher rank is drawn over one with a lower rank (the terrain has rank 0).
export function zbias(root, ranks) {
  let n = 0;
  root.traverse((m) => {
    const r = m.isMesh && ranks[m.name];
    if (!r) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      mat.polygonOffset = true; mat.polygonOffsetFactor = 0; mat.polygonOffsetUnits = -2 * r; n++;   // units only: a slope factor pulls grazing ledges over the wall above them
    }
  });
  return n;
}
