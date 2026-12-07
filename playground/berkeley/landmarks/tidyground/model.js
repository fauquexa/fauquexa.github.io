// tidyground: small corrections to the old campus layers between Doe and the Physics group (owned by the ground cleanup).
//  * removes the invented granite wall of props.glb that runs along z = 44.3 (x -88 .. -8) and x = -88 (z 14 .. 42): no
//    OSM barrier, no building and no photograph has it, and it cuts across the road that leads to the Campanile plaza.
//  * removes the invented "Cal seal" medallion of props.glb lying flat in the middle of Memorial Glade (-152, -117).
// See opus/NOTES.md. Register in app.js LANDMARKS before 'creek': { id: 'tidyground', url: './landmarks/tidyground/model.js' }
const strip = (x0, z0, x1, z1, hw) => {   // axis-aligned strip around a segment
  const a = Math.min(x0, x1) - hw, b = Math.max(x0, x1) + hw, c = Math.min(z0, z1) - hw, d = Math.max(z0, z1) + hw;
  return [[a, c], [b, c], [b, d], [a, d]];
};
export const carveRegions = [
  { poly: strip(-88, 13, -88, 43, 1.6), aboveY: 35, layers: ['props'] },
  { poly: strip(-88, 44.3, -7, 44.3, 1.6), aboveY: 35, layers: ['props'] },
  // the invented "Cal seal" medallion (granite, Cal blue, bronze, gold; r 2.4 m) lying flat in the middle of Memorial Glade:
  // not there in reality (Alain, 2026-12-06)
  { poly: strip(-152.0, -117.2, -152.0, -117.2, 3.0), aboveY: 35, layers: ['props'] },
];
export async function build(THREE) { const g = new THREE.Group(); g.name = 'tidyground'; return g; }
