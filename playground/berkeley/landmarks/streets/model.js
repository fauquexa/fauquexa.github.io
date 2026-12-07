// Streets, parking and street furniture of the campus (opus model).
//  * replaces the 150 old box cars and 175 old benches of props.glb (carved away region by region) with
//    - parked cars (5 low-poly body types, a realistic palette) standing in the stalls of the real parking lots (OSM amenity=parking
//      + parking_space), nose-in, with the lots' asphalt floor and white stall lines draped on the terrain;
//    - benches that sit at the edge of the nearest path, parallel to it, facing it (OSM amenity=bench nodes with their direction first);
//  * road repairs: asphalt patches over the places where the terrain pokes through the baked road ribbons, and zebra crossings
//    at the OSM highway=crossing nodes of the main streets.
// All data comes from ./data.js (generated offline by opus/gen/gen.py from OSM + the baked GLBs); see opus/NOTES.md.
import * as THREE from 'three';
import { DATA } from './data.js?v=4';
import { carGeometries, benchGeometries, tableGeometry } from './vehicles.js';
import { BAKED_Z } from '../../bakedscale.js?v=2';

// The old-car carve rectangles and the road patches were measured on the baked GLBs (old scale); everything else here comes
// from OpenStreetMap. Bring those two onto the map's scale (see ../../bakedscale.js), once, as the module loads.
if (!DATA.__scaled) {
  for (const r of DATA.carve) for (const p of r.poly) p[1] *= BAKED_Z;
  for (const P of DATA.patches) for (const s of P.st) s[1] *= BAKED_Z;
  DATA.__scaled = true;
}

export const carveLayers = ['props'];
// old cars and benches: tight rectangles, in 22 clusters (one bridged polygon each), props layer only
export const carveRegions = DATA.carve.map((r) => ({ poly: r.poly, aboveY: r.aboveY, layers: ['props'] }));

const TYPE_NAMES = ['sedan', 'hatch', 'suv', 'van', 'pickup'];

// the street furniture is the same by day, dusk and night: built once, later builds return a copy sharing geometry and materials
let CACHE_ROOT = null;
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  if (CACHE_ROOT) {
    const r = CACHE_ROOT.clone(true);
    if (typeof window !== 'undefined') window.__streetsStats = { ms: Math.round(performance.now() - t0), triangles: CACHE_ROOT.userData.triangles, time: ctx.time, cached: true };
    return r;
  }
  const G = (x, z) => ctx.sampleGround(x, z);
  const root = new THREE.Group(); root.name = 'streets';
  let tris = 0;
  const addMesh = (m, name) => { m.name = name; root.add(m); tris += (m.isInstancedMesh ? m.count : 1) * ((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3); };

  // ------------------------------------------------------------------ materials
  const asphaltTex = ctx.texPair ? ctx.texPair('asphalt') : null;
  const mAsphalt = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  if (asphaltTex) { mAsphalt.map = asphaltTex.albedo; mAsphalt.normalMap = asphaltTex.normal; }
  const mPaint = new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.7, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const mYellow = new THREE.MeshStandardMaterial({ color: 0xa8832a, roughness: 0.7, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

  // ------------------------------------------------------------------ geometry accumulation helpers
  const mk = () => ({ p: [], uv: [], i: [] });
  const push = (A, x, y, z, u, v) => { A.p.push(x, y, z); A.uv.push(u, v); return A.p.length / 3 - 1; };
  // add triangle (a, b, c) wound counter-clockwise seen from above, whatever the order given
  const upTri = (A, a, b, c) => {
    const p = A.p, ax = p[a * 3], az = p[a * 3 + 2], bx = p[b * 3], bz = p[b * 3 + 2], cx = p[c * 3], cz = p[c * 3 + 2];
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) >= 0) A.i.push(a, b, c); else A.i.push(a, c, b);
  };
  const toGeo = (A) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(A.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(A.uv, 2));
    g.setIndex(A.i); g.computeVertexNormals();
    g.computeBoundingSphere(); return g;
  };
  // a strip along a polyline of stations [x, z, wl, wr]: 4 vertices across (left edge ... right edge), draped
  const UVS = 0.2;

  // ------------------------------------------------------------------ parking lots: asphalt floors
  const FLOOR = 0.039;   // 3.9 cm over the terrain: above the grounds' paving (<= 3.9 cm) so a lot floor wins where they overlap
  const lotA = mk(), hcache = new Map();
  // the generated triangles are large; on a slope the terrain would poke through them, so split them (longest edge) to <= 6 m first; vertex heights are cached
  const subdiv = (a, b, c, out, d = 0) => {
    const e = [[a, b, c], [b, c, a], [c, a, b]].map(([p, q, r]) => [Math.hypot(p[0] - q[0], p[1] - q[1]), p, q, r]).sort((u, v) => v[0] - u[0])[0];
    if (e[0] <= 6 || d > 5) { out.push([a, b, c]); return; }
    const m = [(e[1][0] + e[2][0]) / 2, (e[1][1] + e[2][1]) / 2];
    subdiv(e[1], m, e[3], out, d + 1); subdiv(m, e[2], e[3], out, d + 1);
  };
  for (const L of DATA.lots) {
    const tl = []; for (const t of L.t) subdiv(L.v[t[0]], L.v[t[1]], L.v[t[2]], tl);
    for (const [a, b, c] of tl) {
      const base = lotA.p.length / 3;
      for (const [x, z] of [a, b, c]) { const key = Math.round(x * 20) + ',' + Math.round(z * 20); let h = hcache.get(key); if (h === undefined) { h = G(x, z); hcache.set(key, h); } push(lotA, x, h + FLOOR, z, x * UVS, z * UVS); }
      upTri(lotA, base, base + 1, base + 2);
    }
  }
  if (lotA.p.length) addMesh(new THREE.Mesh(toGeo(lotA), mAsphalt), 'lot_floors');

  // ------------------------------------------------------------------ stall lines (white), deduped
  const lineA = mk(), blueA = mk(), symA = mk(), seen = new Set();
  const lineQuad = (A, x0, z0, x1, z1, hw, lift) => {   // a line from (x0,z0) to (x1,z1), 2*hw wide, two segments
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nx = -dz / l * hw, nz = dx / l * hw;
    const base = A.p.length / 3;
    for (let k = 0; k <= 1; k++) {
      const t = k, x = x0 + dx * t, z = z0 + dz * t;
      push(A, x + nx, G(x + nx, z + nz) + lift, z + nz, 0, 0); push(A, x - nx, G(x - nx, z - nz) + lift, z - nz, 0, 0);
    }
    { const a = base; upTri(A, a, a + 2, a + 1); upTri(A, a + 1, a + 2, a + 3); }
  };
  // accessible stalls (4th value 1, set by roads/opus/gen/prune_streets.py from OSM capacity:disabled): blue lines first,
  // so a line they share with a plain stall stays blue, and a white square standing for the wheelchair symbol
  const stallsSorted = DATA.stalls.slice().sort((a, b) => (b[3] || 0) - (a[3] || 0));
  for (const [x, z, ang, accessible] of stallsSorted) {
    const c = Math.cos(ang), s = Math.sin(ang);
    for (const sg of [-1, 1]) {
      const lx = x - s * sg * 1.3, lz = z + c * sg * 1.3;
      const key = Math.round(lx * 3) + ',' + Math.round(lz * 3) + ',' + (Math.round(Math.abs(Math.cos(ang)) * 4));
      if (seen.has(key)) continue; seen.add(key);
      lineQuad(accessible ? blueA : lineA, lx - c * 2.6, lz - s * 2.6, lx + c * 2.6, lz + s * 2.6, accessible ? 0.06 : 0.05, FLOOR + 0.03);
    }
    if (accessible) lineQuad(symA, x - c * 0.45, z - s * 0.45, x + c * 0.45, z + s * 0.45, 0.45, FLOOR + 0.03);
  }
  if (lineA.p.length) { const g = toGeo(lineA); addMesh(new THREE.Mesh(g, mPaint), 'stall_lines'); }
  if (blueA.p.length) addMesh(new THREE.Mesh(toGeo(blueA), new THREE.MeshStandardMaterial({ color: 0x2f62c4, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })), 'stall_lines_accessible');
  if (symA.p.length) addMesh(new THREE.Mesh(toGeo(symA), mPaint), 'stall_symbols');

  // ------------------------------------------------------------------ parked cars (instanced)
  const palette = DATA.colors.map((c) => new THREE.Color(c));
  const byType = TYPE_NAMES.map(() => []);
  DATA.cars.forEach((c) => byType[c[3]].push(c));
  const mBody = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.4 });
  const mDark = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.2 });
  const M4 = new THREE.Matrix4(), fv = new THREE.Vector3(), rv = new THREE.Vector3(), uv_ = new THREE.Vector3();
  const basisMatrix = (x, y, z, f, r) => {    // f = forward (x), r = across (z); builds an orthonormal frame
    f.normalize(); uv_.crossVectors(r, f).normalize(); rv.crossVectors(f, uv_).normalize();
    return M4.makeBasis(f, uv_, rv).setPosition(x, y, z);
  };
  TYPE_NAMES.forEach((name, ti) => {
    const list = byType[ti]; if (!list.length) return;
    const { body, dark, type: T } = carGeometries(name);
    const ib = new THREE.InstancedMesh(body, mBody, list.length), id = new THREE.InstancedMesh(dark, mDark, list.length);
    list.forEach((c, k) => {
      const [x, z, ang, , col] = c, ca = Math.cos(ang), sa = Math.sin(ang), hb = T.wb / 2, hw = T.W / 2 - 0.1;
      // wheel contact points -> ride height, pitch and roll
      const h = (a, b) => G(x + ca * a - sa * b, z + sa * a + ca * b) + FLOOR;
      const fl = h(hb, -hw), fr = h(hb, hw), rl = h(-hb, -hw), rr = h(-hb, hw);
      const y = (fl + fr + rl + rr) / 4;
      fv.set(ca, ((fl + fr) / 2 - (rl + rr) / 2) / T.wb, sa);
      rv.set(-sa, ((fr + rr) / 2 - (fl + rl) / 2) / (2 * hw), ca);
      ib.setMatrixAt(k, basisMatrix(x, y, z, fv, rv)); id.setMatrixAt(k, M4);
      ib.setColorAt(k, palette[col]);
    });
    for (const m of [ib, id]) { m.instanceMatrix.needsUpdate = true; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; }
    ib.instanceColor.needsUpdate = true;
    addMesh(ib, 'cars_' + name + '_body'); addMesh(id, 'cars_' + name + '_dark');
  });

  // ------------------------------------------------------------------ benches (instanced)
  const mWood = new THREE.MeshStandardMaterial({ color: 0x8b5e38, roughness: 0.85, metalness: 0 });
  const mStone = new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.9, metalness: 0 });
  const mIron = new THREE.MeshStandardMaterial({ color: 0x2b2e31, roughness: 0.55, metalness: 0.5 });
  for (const [hasBack, stone] of [[1, 0], [0, 0], [1, 1], [0, 1]]) {
    const list = DATA.benches.filter((b) => b[3] === hasBack && b[4] === stone); if (!list.length) continue;
    const { wood, iron } = benchGeometries(!!hasBack);
    const iw = new THREE.InstancedMesh(wood, stone ? mStone : mWood, list.length), ii = new THREE.InstancedMesh(iron, stone ? mStone : mIron, list.length);
    list.forEach((b, k) => {
      const [x, z, ang] = b, ca = Math.cos(ang), sa = Math.sin(ang);
      // 4 ground points under the bench (front/back x left/right)
      const h = (a, c) => G(x + ca * a - sa * c, z + sa * a + ca * c);
      const fl = h(0.26, -0.8), fr = h(0.26, 0.8), bl = h(-0.26, -0.8), br = h(-0.26, 0.8);
      const y = Math.max(fl, fr, bl, br) - 0.035;           // legs end 6 cm below the seat frame: the highest corner touches
      const sf = Math.max(-0.3, Math.min(0.3, ((fl + fr) / 2 - (bl + br) / 2) / 0.52)), sr = Math.max(-0.3, Math.min(0.3, ((fr + br) / 2 - (fl + bl) / 2) / 1.6));
      fv.set(ca, sf, sa); rv.set(-sa, sr, ca);
      iw.setMatrixAt(k, basisMatrix(x, y, z, fv, rv)); ii.setMatrixAt(k, M4);
    });
    for (const m of [iw, ii]) { m.instanceMatrix.needsUpdate = true; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; }
    addMesh(iw, `benches_seat_${hasBack}${stone}`); addMesh(ii, `benches_frame_${hasBack}${stone}`);
  }

  if (DATA.tables.length) {
    const it = new THREE.InstancedMesh(tableGeometry(), mWood, DATA.tables.length);
    DATA.tables.forEach((b, k) => {
      const [x, z, ang] = b, ca = Math.cos(ang), sa = Math.sin(ang);
      const h = (a, c) => G(x + ca * a - sa * c, z + sa * a + ca * c);
      const y = Math.max(h(0.3, -0.8), h(0.3, 0.8), h(-0.3, -0.8), h(-0.3, 0.8)) - 0.02;
      fv.set(ca, 0, sa); rv.set(-sa, 0, ca);
      it.setMatrixAt(k, basisMatrix(x, y, z, fv, rv));
    });
    it.instanceMatrix.needsUpdate = true; it.castShadow = true; it.receiveShadow = true; it.frustumCulled = false;
    addMesh(it, 'picnic_tables');
  }

  // ------------------------------------------------------------------ road repairs: patches over holes in the baked asphalt
  const patA = mk(), dashA = mk();
  for (const P of DATA.patches) {
    const st = P.st, n = st.length; if (n < 2) continue;
    const base = patA.p.length / 3;
    for (let i = 0; i < n; i++) {
      const a = st[Math.max(0, i - 1)], b = st[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx, wl = Math.max(st[i][2], 1.2) + 0.15, wr = Math.max(st[i][3], 1.2) + 0.15;
      for (const o of [wl, wl / 3, -wr / 3, -wr]) { const x = st[i][0] + nx * o, z = st[i][1] + nz * o; push(patA, x, G(x, z) + FLOOR, z, x * UVS, z * UVS); }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < 3; k++) {
      const a = base + i * 4 + k, b = a + 1, c = a + 4, d = a + 5; upTri(patA, a, c, b); upTri(patA, b, c, d);
    }
    // yellow dashed centre line along patched main streets (the old centre line is covered by the patch)
    const wide = st[Math.floor(n / 2)][2] + st[Math.floor(n / 2)][3] > 6.5;
    if (wide) for (let i = 0; i < n - 1; i++) lineQuad(dashA, st[i][0], st[i][1], st[i + 1][0], st[i + 1][1], 0.08, FLOOR + 0.03);
  }
  // centre lines on stretches of the main streets where the baked model has none
  for (const run of DATA.centre) for (let i = 0; i < run.length - 1; i++) lineQuad(dashA, run[i][0], run[i][1], run[i + 1][0], run[i + 1][1], 0.08, FLOOR + 0.03);
  if (patA.p.length) addMesh(new THREE.Mesh(toGeo(patA), mAsphalt), 'road_patches');
  if (dashA.p.length) addMesh(new THREE.Mesh(toGeo(dashA), mYellow), 'centre_lines');

  // ------------------------------------------------------------------ zebra crossings on the main streets
  const zebA = mk();
  for (const [x, z, ang, wl, wr] of DATA.crossings) {
    const tx = Math.cos(ang), tz = Math.sin(ang), nx = -tz, nz = tx;
    const half = 1.5;
    for (let o = -wr + 0.55; o <= wl - 0.5; o += 0.95) {
      const base = zebA.p.length / 3;
      for (const [a, b] of [[-half, o - 0.25], [half, o - 0.25], [half, o + 0.25], [-half, o + 0.25]]) {
        const px = x + tx * a + nx * b, pz = z + tz * a + nz * b; push(zebA, px, G(px, pz) + FLOOR + 0.03, pz, 0, 0);
      }
      upTri(zebA, base, base + 1, base + 2); upTri(zebA, base, base + 2, base + 3);
    }
  }
  if (zebA.p.length) addMesh(new THREE.Mesh(toGeo(zebA), mPaint), 'crosswalks');

  root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) { o.receiveShadow = true; o.castShadow = false; o.userData.noShadow = true; } });
  console.log(`[streets] built in ${Math.round(performance.now() - t0)} ms, ${Math.round(tris)} triangles (${DATA.cars.length} cars, ${DATA.benches.length} benches, ${DATA.lots.length} lots, ${DATA.crossings.length} crossings, ${DATA.patches.length} patches)`);
  root.userData.triangles = tris;
  CACHE_ROOT = root;
  if (typeof window !== 'undefined') window.__streetsStats = { ms: Math.round(performance.now() - t0), triangles: Math.round(tris), time: ctx.time };
  return root;
}
