// Area module: Sproul Plaza and its surroundings, UC Berkeley (the ground between the buildings, not the buildings).
// Upper Sproul from the fountain to Sather Gate, the promenade down to Bancroft & Telegraph, Lower Sproul (MLK Union,
// Eshleman, Zellerbach), Dwinelle Plaza, and the campus edge along Bancroft Way from Telegraph to Dana.
// What is really there (refs: Wikimedia Commons Category:Sproul Plaza / Sather Gate / Lower Sproul Plaza, ESRI aerial;
// photos kept outside the repo): pollarded London planes in grates, in a single row along the Chavez / MLK side and a double row on the
// Sproul Hall side of Upper Sproul, with the green bulletin kiosks between the two east rows; student-club tables and pop-up
// canopies along the walk; black lamp posts; a double row of planes down the promenade to Bancroft; Lower Sproul with the
// Golden Bear on its column by Zellerbach, café tables under umbrellas and planes; Dwinelle Plaza with tree planters and a
// round planter by Sather Road; street trees along the Bancroft sidewalk.
// Sather Gate itself is rebuilt here (the old block gate in the zone layer is carved); its bridge is the creek module's.
// The paving stays the ground modules' (grounds, grounds2, groundsw); only two brick overlays sit 1.8 cm over it (the gate's
// apron, the Lower Sproul brick field). Sproul Hall, its steps and its grounds2 apron are not touched.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { M, clean, Batcher, lampPost, lathe, boxUV } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { limb, shrubMound } from '../esplanade/trees.js';
import { slabLift } from '../lib/slab.js?v=3';
import { removeTreesEverywhere } from '../treeclear/model.js';
import { grateTex, flyerTex, bannerTex, giltTex, grilleTex, archGrilleTex, brickTex, bandBrickTex } from './tex.js?v=1';

// ------------------------------------------------------------------ layout (map metres: x east, z south)
const range = (a, b, s) => { const o = []; for (let v = a; v <= b + 1e-6; v += s) o.push(+v.toFixed(2)); return o; };
// London planes. g = grate under the tree (paved), s = size factor
const PLANES = [
  // Upper Sproul: one row on the Chavez side, two on the Sproul Hall side (kiosks between them)
  ...range(213, 261, 8).map((z) => [-155.6, z, 1, 0.9]),
  ...range(212, 260, 8).map((z) => [-141.5, z, 1, 1.0]),
  ...range(216, 264, 8).map((z) => [-133.6, z, 1, 0.95]),
  // the promenade from the fountain down to Bancroft (MLK east side)
  ...range(299, 347, 8).map((z) => [-128.7, z, 1, 0.92]),
  ...range(303, 343, 8).map((z) => [-120.4, z, 1, 0.95]),
  // brick field round Ludwig's Fountain: the trees on its south edge by MLK
  [-160.5, 270.5, 1, 0.9], [-129.5, 290.5, 1, 0.95],
  // Lower Sproul: two big planes in the plaza, three in the planters below Chavez
  [-228.0, 333.0, 1, 1.15], [-206.0, 330.0, 1, 1.1],
  [-215.0, 290.3, 0, 0.85], [-205.0, 289.0, 0, 0.8], [-197.0, 287.3, 0, 0.85],
  // Dwinelle Plaza: trees in the planters
  [-200.5, 149.5, 0, 1.1], [-188.5, 142.0, 0, 1.0], [-180.5, 138.5, 0, 1.05], [-172.5, 137.5, 0, 0.95], [-146.5, 155.0, 0, 1.0],
];
// Bancroft Way north sidewalk: the kerb runs from (-105, 369) west-north-west; street trees 1.3 m in from it
const kerbZ = (x) => 369 + (-105 - x) * 0.073;
const BANCROFT = range(-330, -148, 11.5).filter((x) => !(x > -210 && x < -194) && !(x > -280 && x < -264) && !(x > -238 && x < -226))
  .map((x) => [x, kerbZ(x) - 1.3, 1, 0.82]);
// old trees removed: stumps without crowns on the Bancroft edge, and the odd trees standing where the plane rows are
export const KILL = [[-192.5, 351.13], [-304.5, 360.07], [-316.5, 367.02], [-155.5, 207.1], [-134.5, 332.26]];

// bulletin kiosks between the two east rows of Upper Sproul
const KIOSKS = [[-137.6, 232], [-137.6, 240.5], [-137.6, 249], [-137.6, 257.5]];
// club tables: [x, z, facing angle (rad, 0 = facing +x), canopy colour index or -1]
const TABLES = [
  [-145.3, 214, -Math.PI / 2 * 0 + Math.PI, -1], [-145.3, 222.5, Math.PI, 0], [-145.3, 231, Math.PI, -1], [-145.3, 247, Math.PI, 1],
  [-145.3, 255.5, Math.PI, -1], [-152.6, 218, 0, -1], [-152.6, 226.5, 0, 2], [-152.6, 243, 0, -1], [-152.6, 251.5, 0, -1],
  [-133.6, 303.5, Math.PI, -1], [-133.6, 312, Math.PI, 0], [-124.8, 322, 0, -1],
];
// lamp posts (black, globe), benches [x, z, angle], bins, bike racks [x, z, angle, n]
const LAMPS = [
  [-155.6, 217], [-155.6, 233], [-155.6, 249], [-155.6, 265], [-133.6, 220], [-133.6, 236], [-133.6, 252],
  [-128.7, 295], [-128.7, 311], [-128.7, 327], [-128.7, 343], [-120.4, 307], [-120.4, 323], [-120.4, 339],
  [-160.5, 281], [-138.5, 284], [-218, 300], [-200, 318], [-226, 343],
  [-196, 131], [-176, 149], [-160, 140], [-160, 163],
];
const BENCHES = [
  [-141.5, 216, Math.PI / 2], [-141.5, 224, Math.PI / 2], [-141.5, 248, Math.PI / 2], [-133.6, 228, -Math.PI / 2], [-133.6, 244, -Math.PI / 2],
  [-125.0, 299, Math.PI / 2], [-125.0, 315, Math.PI / 2], [-125.0, 331, Math.PI / 2], [-124.8, 339, Math.PI / 2],
  [-192, 147, 0], [-184, 133.5, Math.PI], [-170, 151, 0], [-153, 151, Math.PI / 2],
  [-196, 340, 0], [-214, 343, 0],
];
const BINS = [[-155.3, 220], [-134.6, 223.5], [-156.3, 257], [-128.2, 303], [-128.2, 335], [-121.4, 315], [-197, 297], [-178, 147], [-150, 160]];
const RACKS = [[-196.0, 278.8, 0, 7], [-112.6, 353.5, Math.PI / 2, 6], [-150.5, 293.5, 0, 6], [-245, 380.5, 0.07, 6], [-180.5, 376.0, 0.07, 6]];
// round café tables with umbrellas, Lower Sproul
const CAFE = [[-201.5, 303, 0], [-196.5, 307.5, 1], [-201.5, 312, 0], [-196.5, 316.5, 1], [-201.5, 321, 0], [-216, 296.5, 1], [-210, 296.5, 0], [-163.5, 283.5, 1], [-168.5, 286.5, 0]];
// Dwinelle Plaza planters: square concrete boxes [x, z, half size, height], round one [x, z, r]
const PLANTERS = [[-200.5, 149.5, 2.3, 0.45], [-188.5, 142.0, 2.0, 0.45], [-180.5, 138.5, 2.0, 0.45], [-172.5, 137.5, 2.0, 0.45], [-176.0, 160.5, 2.0, 0.42], [-168.0, 160.5, 2.0, 0.42]];
const ROUND = [[-146.5, 155.0, 2.6]];
// shrubs in the Lower Sproul terrace beds below Chavez (the beds and their walls are grounds2's): [x, z, size]
const BED_SHRUBS = [[-218.3, 290.6, 0.9], [-217.6, 292.6, 0.8], [-212.5, 288.4, 0.9], [-210.6, 290.0, 0.7], [-213.0, 292.6, 0.8],
  [-207.3, 288.0, 0.8], [-203.0, 290.6, 0.8], [-200.0, 286.3, 0.8], [-195.8, 289.2, 0.9], [-193.8, 285.2, 0.7], [-199.0, 289.6, 0.7]];
// the Golden Bear on its column at Lower Sproul, by Zellerbach's north-east corner (the bear faces east, into the plaza)
const BEAR = [-229.6, 298.4, Math.PI / 2];

// ------------------------------------------------------------------ carving: the old campus model's props (benches, lamps,
// tables) inside the plazas that are refurnished here; the site paths belong to the ground modules and stay
const PROPS_POLYS = [
  [[-163, 203], [-127.5, 203], [-126.5, 268], [-163, 268]],
  [[-139, 288], [-111, 288], [-111, 352], [-139, 352]],
  [[-235, 280], [-186, 280], [-186, 348], [-235, 348]],
  [[-206, 122], [-142, 122], [-142, 169], [-206, 169]],
];
// Sather Gate: the old block model of the gate (zone layer) is replaced by satherGate() below
const GATE = [-148.55, 201.7];
export const carveRegions = [
  ...PROPS_POLYS.map((poly) => ({ poly, aboveY: -50, layers: ['props'] })),
  { poly: [[-157.4, 199.95], [-139.7, 199.95], [-139.7, 203.5], [-157.4, 203.5]], aboveY: 32.3, layers: ['zone'] },
];
export function clearTrees(treesRoot) { return removeTreesEverywhere(treesRoot, KILL); }

// ------------------------------------------------------------------ terrain: the map's regular grid (as the grounds modules)
function terrainGrid(root) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3(), P = [];
  root.traverse((m) => {
    if (!m.isMesh) return;
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); P.push(v.x, v.y, v.z); }
  });
  const n = P.length / 3, xs = new Float64Array(n), zs = new Float64Array(n);
  for (let i = 0; i < n; i++) { xs[i] = P[3 * i]; zs[i] = P[3 * i + 2]; }
  xs.sort(); zs.sort();
  const uniq = (a) => { let c = 1; for (let i = 1; i < a.length; i++) if (a[i] - a[i - 1] > 0.5) c++; return c; };
  const nx = uniq(xs), nz = uniq(zs), x0 = xs[0], z0 = zs[0], dx = (xs[n - 1] - x0) / (nx - 1), dz = (zs[n - 1] - z0) / (nz - 1);
  const Hg = new Float32Array(nx * nz);
  for (let i = 0; i < n; i++) {
    const ix = Math.round((P[3 * i] - x0) / dx), iz = Math.round((P[3 * i + 2] - z0) / dz);
    if (ix >= 0 && ix < nx && iz >= 0 && iz < nz) Hg[iz * nx + ix] = P[3 * i + 1];
  }
  return (x, z) => {
    const fx = (x - x0) / dx, fz = (z - z0) / dz;
    const i = Math.min(nx - 2, Math.max(0, Math.floor(fx))), j = Math.min(nz - 2, Math.max(0, Math.floor(fz))), s = fx - i, t = fz - j, k = j * nx + i;
    const h00 = Hg[k], h10 = Hg[k + 1], h01 = Hg[k + nx], h11 = Hg[k + nx + 1];
    return s + t <= 1 ? h00 + s * (h10 - h00) + t * (h01 - h00) : h11 + (1 - s) * (h01 - h11) + (1 - t) * (h10 - h11);
  };
}

// ------------------------------------------------------------------ parts (local metres, origin at the ground)
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hsh = (x, y, z, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };
// a pollarded London plane in leaf, the map's low-poly look: clean trunk to ~3 m, a knuckled head, 4-5 scaffold limbs, and a
// broad flat-topped crown of faceted clumps (crowns of neighbours 8 m apart just meet)
function planeLeafy(seed) {
  const R = rng(seed * 7919 + 101), bark = [], leaf = [];
  const H0 = 3.3 + R() * 0.5, lean = V((R() - 0.5) * 0.25, 0, (R() - 0.5) * 0.25), head = V(lean.x, H0, lean.z);
  bark.push(limb(V(0, -0.3, 0), V(lean.x * 0.1, 0.45, lean.z * 0.1), 0.36, 0.25, 8, 1));
  bark.push(limb(V(lean.x * 0.1, 0.45, lean.z * 0.1), head, 0.25, 0.21, 8, 2, 0, 1.4));
  const nP = 4 + (R() < 0.5 ? 1 : 0), a0 = R() * Math.PI * 2;
  const tips = [];
  for (let k = 0; k < nP; k++) {
    const az = a0 + (k / nP) * Math.PI * 2 + (R() - 0.5) * 0.4, el = (36 + R() * 16) * Math.PI / 180, L = 2.3 + R() * 0.6;
    const d = V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)), p1 = head.clone().addScaledVector(d, L);
    bark.push(limb(head.clone().addScaledVector(d, 0.05), p1, 0.15, 0.08, 6, 2, -0.08));
    tips.push([p1, az]);
  }
  const clump = (c, r, sy) => {
    const g = new THREE.IcosahedronGeometry(r, 1), pos = g.attributes.position, sd = R() * 100;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 0.84 + hsh(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3), sd) * 0.32;
      pos.setXYZ(i, x * k, y * k * sy, z * k);
    }
    g.translate(c.x, c.y, c.z); return clean(g);
  };
  // a full rounded crown: a clump over every limb tip, lower clumps between them, two on top
  for (const [p, az] of tips) {
    leaf.push(clump(V(p.x + Math.cos(az) * 0.7, p.y + 0.7 + R() * 0.3, p.z + Math.sin(az) * 0.7), 1.75 + R() * 0.3, 0.82));
    const am = az + Math.PI / nP;
    leaf.push(clump(V(head.x + Math.cos(am) * 2.5, H0 + 1.9 + R() * 0.3, head.z + Math.sin(am) * 2.5), 1.45 + R() * 0.25, 0.8));
  }
  leaf.push(clump(V(head.x + 0.7, H0 + 3.7, head.z + 0.3), 1.9, 0.78));
  leaf.push(clump(V(head.x - 0.6, H0 + 3.5, head.z - 0.5), 1.8, 0.78));
  const g = mergeGeometries(leaf, false);
  boxUV(g, 1 / 2.0);       // leaf clusters at ~2 m, projected per facet (no streaks on the sides)
  return { bark: mergeGeometries(bark, false), leaf: g };
}
// Sather Gate (J. G. Howard, 1910), on the south end of Sather Bridge: four granite pylons with lamp globes, the open central
// bronze arch with its crest, and a grille gate on either side. Local frame: x along the gate (east), origin at the centre,
// on the ground; the arch is 5.8 m wide, the whole gate 16 m.
function satherGate(B, X, Z, Y) {
  const T = (gx, gy, gz) => M(X + gx, Y + gy, Z + gz);
  const pylon = (cx, w, h, globeK) => {
    B.add('granite', new THREE.BoxGeometry(w + 0.3, 0.45, w + 0.3), T(cx, 0.1, 0), { uvScale: 0.8 });
    B.add('granite', new THREE.BoxGeometry(w + 0.12, 0.2, w + 0.12), T(cx, 0.42, 0), { uvScale: 0.8 });
    B.add('granite', new THREE.BoxGeometry(w, h - 0.9, w), T(cx, 0.52 + (h - 0.9) / 2, 0), { uvScale: 0.8 });
    B.add('granite', new THREE.BoxGeometry(w + 0.16, 0.16, w + 0.16), T(cx, h - 0.3, 0), { uvScale: 0.8 });
    B.add('granite', new THREE.BoxGeometry(w + 0.3, 0.24, w + 0.3), T(cx, h - 0.1, 0), { uvScale: 0.8 });
    B.add('granite', new THREE.BoxGeometry(w * 0.7, 0.22, w * 0.7), T(cx, h + 0.13, 0), { uvScale: 0.8 });
    for (const s of [-1, 1]) B.add('graniteDark', new THREE.BoxGeometry(w * 0.62, (h - 1.6) * 0.55, 0.04), T(cx, 0.9 + (h - 1.6) * 0.45, s * (w / 2 + 0.005)), { uvScale: 0.8 });   // recessed panel
    // lamp: bronze urn and stem, the frosted globe
    B.add('bronze', lathe([[0, 0], [0.22, 0], [0.26, 0.08], [0.16, 0.22], [0.09, 0.3], [0.06, 0.55], [0.1, 0.6], [0, 0.62]], 12), T(cx, h + 0.24, 0), { uv: false });
    B.add(globeK, new THREE.SphereGeometry(0.3, 16, 12), T(cx, h + 1.1, 0), { uv: false });
    B.add('bronze', new THREE.CylinderGeometry(0.05, 0.08, 0.12, 10), T(cx, h + 1.43, 0), { uv: false });
  };
  const IN = 3.55, OUT = 7.4;
  for (const s of [-1, 1]) { pylon(s * IN, 1.3, 5.7, 'globe'); pylon(s * OUT, 1.05, 4.4, 'globe'); }
  // the central arch: bronze posts against the inner pylons, a semicircular band (two concentric arcs), the grille in the
  // spandrels, the crest (cartouche) at the top
  const r0 = 2.9, yS = 4.3;                      // half span, springing height
  B.add('bronze', new THREE.BoxGeometry(0.28, yS, 0.3), T(-r0 + 0.14, yS / 2, 0), { uv: false });
  B.add('bronze', new THREE.BoxGeometry(0.28, yS, 0.3), T(r0 - 0.14, yS / 2, 0), { uv: false });
  const band = (ri, ro, d) => {           // a half ring (flattened to an elliptical arch), d thick
    const sh = new THREE.Shape(); sh.absarc(0, 0, ro, 0, Math.PI, false); sh.absarc(0, 0, ri, Math.PI, 0, true);
    const x = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 24 }); x.translate(0, 0, -d / 2); x.scale(1, 0.62, 1); return x;
  };
  B.add('bronze', band(r0 - 0.28, r0, 0.32), T(0, yS, 0), { uv: false });
  B.add('bronze', band(r0 - 0.6, r0 - 0.5, 0.12), T(0, yS, 0), { uv: false });
  // spandrel grilles and the open tracery over the arch, alpha-tested
  B.add('archGrille', new THREE.PlaneGeometry(2 * r0, 1.8), T(0, yS + 0.9, 0), { uv: false });
  // crest: an oval cartouche with a frame, a little higher than the band
  B.add('bronze', new THREE.CylinderGeometry(0.62, 0.62, 0.16, 24).rotateX(Math.PI / 2).scale(0.85, 1.1, 1), T(0, yS + 2.25, 0), { uv: false });
  B.add('bronze', new THREE.TorusGeometry(0.66, 0.07, 6, 24).scale(0.85, 1.1, 1), T(0, yS + 2.25, 0), { uv: false });
  B.add('bronze', new THREE.ConeGeometry(0.22, 0.5, 8), T(0, yS + 3.1, 0), { uv: false });
  for (const s of [-1, 1]) B.add('bronze', new THREE.TorusGeometry(0.35, 0.06, 6, 14, Math.PI * 1.4), T(s * 0.95, yS + 1.9, 0), { uv: false });
  // side gates between inner and outer pylons: frame, grille leaves, a low arched top with a small crest
  for (const s of [-1, 1]) {
    const cx = s * (IN + OUT) / 2, w = OUT - IN - (1.3 + 1.05) / 2, h = 3.6;
    B.add('bronze', new THREE.BoxGeometry(w, 0.14, 0.18), T(cx, h, 0), { uv: false });
    B.add('bronze', new THREE.BoxGeometry(w, 0.12, 0.14), T(cx, 0.12, 0), { uv: false });
    B.add('grille', new THREE.PlaneGeometry(w, h - 0.15), T(cx, h / 2 + 0.05, 0), { uvScale: 1 / 2.4 });
    B.add('bronze', band(w / 2 - 0.12, w / 2, 0.16), T(cx, h, 0), { uv: false });
    B.add('grille', new THREE.CircleGeometry(w / 2 - 0.12, 16, 0, Math.PI).scale(1, 0.62, 1), T(cx, h, 0), { uvScale: 1 / 2.4 });
    B.add('bronze', new THREE.SphereGeometry(0.16, 10, 8), T(cx, h + w * 0.31 + 0.12, 0), { uv: false });
  }
}
// bulletin kiosk (Upper Sproul): a dark green steel box papered with flyers, a hipped cap
function kiosk(B, x, z, y, a) {
  const T = (gx, gy, gz) => M(x, y, z, a).multiply(M(gx, gy, gz));
  B.add('kioskBoard', new THREE.BoxGeometry(1.25, 1.9, 0.85), T(0, 1.25, 0), { uvScale: 1 / 2.2 });
  B.add('kioskFrame', new THREE.BoxGeometry(1.33, 0.3, 0.93), T(0, 0.15, 0));
  B.add('kioskFrame', new THREE.BoxGeometry(1.55, 0.1, 1.15), T(0, 2.25, 0));
  B.add('kioskFrame', new THREE.ConeGeometry(1.0, 0.38, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.74), T(0, 2.49, 0));
  B.add('kioskFrame', new THREE.SphereGeometry(0.07, 8, 6), T(0, 2.72, 0));
}
// folding club table with a cloth, two chairs behind it, an A-frame sign in front, and sometimes a pop-up canopy
function clubTable(B, x, z, y, a, canopy, k) {
  const T = (gx, gy, gz, ry = 0, rx = 0) => M(x, y, z, a).multiply(M(gx, gy, gz, ry, 1, 1, 1, rx));
  B.add('tableTop', new THREE.BoxGeometry(0.76, 0.04, 1.83), T(0, 0.73, 0));
  B.add(['cloth0', 'cloth1', 'cloth2', 'cloth3'][k % 4], new THREE.BoxGeometry(0.02, 0.62, 1.85), T(0.39, 0.42, 0));
  B.add('tableTop', new THREE.BoxGeometry(0.03, 0.7, 0.03), T(-0.3, 0.36, 0.85)); B.add('tableTop', new THREE.BoxGeometry(0.03, 0.7, 0.03), T(-0.3, 0.36, -0.85));
  for (const s of [-0.45, 0.45]) {           // chairs behind (seat, back, legs)
    B.add('chair', new THREE.BoxGeometry(0.42, 0.03, 0.42), T(-0.75, 0.45, s));
    B.add('chair', new THREE.BoxGeometry(0.03, 0.4, 0.42), T(-0.97, 0.68, s));
    for (const [lx, lz] of [[-0.55, 0.19], [-0.55, -0.19], [-0.95, 0.19], [-0.95, -0.19]]) B.add('chair', new THREE.BoxGeometry(0.025, 0.45, 0.025), T(lx, 0.22, s + lz));
  }
  // A-frame sign: two boards leaning together, 1.1 m in front
  for (const s of [-1, 1]) B.add('sign' + (k % 4), new THREE.BoxGeometry(0.02, 0.9, 0.6), T(1.15 + s * 0.13, 0.45, 0.4, 0, 0).multiply(M(0, 0, 0, 0, 1, 1, 1, 0, s * 0.28)), { uvScale: 1 / 0.9 });
  if (canopy >= 0) {
    const ck = 'canopy' + canopy, h = 2.4, w = 1.5;
    for (const [lx, lz] of [[-w, -w], [-w, w], [w, -w], [w, w]]) B.add('frame', new THREE.BoxGeometry(0.04, h, 0.04), T(lx - 0.2, h / 2, lz));
    B.add(ck, new THREE.BoxGeometry(3.05, 0.22, 3.05), T(-0.2, h + 0.08, 0));
    B.add(ck, new THREE.ConeGeometry(2.16, 0.55, 4, 1).rotateY(Math.PI / 4), T(-0.2, h + 0.47, 0));
  }
}
function bench(B, x, z, y, a) {
  const T = (gx, gy, gz, rz = 0) => M(x, y, z, a).multiply(M(gx, gy, gz, 0, 1, 1, 1, 0, rz));
  for (let i = 0; i < 4; i++) B.add('wood', new THREE.BoxGeometry(0.09, 0.04, 1.8), T(-0.2 + i * 0.11, 0.45, 0));
  for (let i = 0; i < 3; i++) B.add('wood', new THREE.BoxGeometry(0.03, 0.09, 1.8), T(-0.3, 0.62 + i * 0.12, 0, -0.18));
  for (const s of [-0.75, 0.75]) {
    B.add('iron', new THREE.BoxGeometry(0.5, 0.05, 0.06), T(-0.05, 0.42, s));
    B.add('iron', new THREE.BoxGeometry(0.05, 0.43, 0.06), T(0.17, 0.21, s)); B.add('iron', new THREE.BoxGeometry(0.05, 0.85, 0.06), T(-0.27, 0.42, s, -0.18));
  }
}
function bin(B, x, z, y) {
  B.add('bin', new THREE.CylinderGeometry(0.29, 0.27, 0.92, 12), M(x, y + 0.46, z));
  B.add('iron', new THREE.CylinderGeometry(0.31, 0.31, 0.08, 12), M(x, y + 0.96, z));
}
function rack(B, x, z, y, a, n) {
  for (let i = 0; i < n; i++) {
    const T = (gx, gy, gz) => M(x, y, z, a).multiply(M(gx, gy, gz));
    const s = (i - (n - 1) / 2) * 0.9;
    for (const e of [-0.3, 0.3]) B.add('steel', new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), T(e, 0.42, s));
    B.add('steel', new THREE.CylinderGeometry(0.025, 0.025, 0.6, 6).rotateZ(Math.PI / 2), T(0, 0.85, s));
  }
}
function cafe(B, x, z, y, k) {
  B.add('steel', new THREE.CylinderGeometry(0.45, 0.45, 0.03, 16), M(x, y + 0.73, z));
  B.add('steel', new THREE.CylinderGeometry(0.03, 0.03, 2.3, 6), M(x, y + 1.15, z));
  B.add(k ? 'umbBlue' : 'umbWhite', new THREE.ConeGeometry(1.35, 0.45, 8, 1, true), M(x, y + 2.25, z));
  B.add(k ? 'umbBlue' : 'umbWhite', new THREE.ConeGeometry(1.35, 0.45, 8, 1, true).scale(1, -0.15, 1), M(x, y + 2.03, z));
  for (let c = 0; c < 3; c++) {
    const a = c * 2.1 + k, cx = x + Math.cos(a) * 0.75, cz = z + Math.sin(a) * 0.75;
    B.add('chair', new THREE.BoxGeometry(0.4, 0.03, 0.4), M(cx, y + 0.45, cz, -a));
    B.add('chair', new THREE.BoxGeometry(0.03, 0.4, 0.4), M(cx + Math.cos(a) * 0.2, y + 0.67, cz + Math.sin(a) * 0.2, -a));
    B.add('chair', new THREE.CylinderGeometry(0.02, 0.02, 0.45, 5), M(cx, y + 0.22, cz));
  }
}
// the Golden Bear (bronze, gilt) striding on a granite column
function bearColumn(B, x, z, y, a) {
  const T = (gx, gy, gz, sx = 1, sy = 1, sz = 1, rz = 0) => M(x, y, z, a).multiply(M(gx, gy, gz, 0, sx, sy, sz, 0, rz));
  B.add('granite', new THREE.BoxGeometry(1.3, 0.5, 1.3), T(0, 0.25, 0), { uvScale: 0.7 });
  B.add('granite', new THREE.BoxGeometry(0.95, 0.25, 0.95), T(0, 0.62, 0), { uvScale: 0.7 });
  B.add('granite', new THREE.CylinderGeometry(0.36, 0.42, 4.0, 16), T(0, 2.74, 0), { uvScale: 0.7 });
  B.add('granite', new THREE.BoxGeometry(1.0, 0.22, 1.0), T(0, 4.85, 0), { uvScale: 0.7 });
  const Y0 = 4.96, s = (gx, gy, gz, rx, ry, rz, rot = 0) => B.add('gilt', new THREE.SphereGeometry(1, 12, 9), T(gx, Y0 + gy, gz, rx, ry, rz, rot), { uvScale: 2 });
  s(0, 0.72, 0, 0.62, 0.36, 0.34);                  // body (along +x, the way it faces)
  s(0.38, 0.8, 0, 0.32, 0.38, 0.33);                // shoulders hump
  s(0.72, 0.78, 0, 0.2, 0.2, 0.19);                 // head
  s(0.92, 0.72, 0, 0.13, 0.09, 0.1);                // snout
  s(0.66, 0.97, 0.11, 0.05, 0.06, 0.04); s(0.66, 0.97, -0.11, 0.05, 0.06, 0.04);   // ears
  for (const [lx, lz, sw] of [[0.42, 0.17, 0.2], [0.3, -0.17, -0.25], [-0.4, 0.17, -0.2], [-0.45, -0.17, 0.22]]) B.add('gilt', new THREE.CylinderGeometry(0.11, 0.09, 0.62, 8), T(lx, Y0 + 0.31, lz, 1, 1, 1, sw), { uvScale: 2 });
}
function planterBox(B, x, z, y, h, H) {
  for (const [dx, dz, sx, sz] of [[0, -h, 2 * h + 0.25, 0.25], [0, h, 2 * h + 0.25, 0.25], [-h, 0, 0.25, 2 * h - 0.25], [h, 0, 0.25, 2 * h - 0.25]])
    B.add('conc', new THREE.BoxGeometry(sx, H + 0.3, sz), M(x + dx, y + (H - 0.3) / 2, z + dz), { uvScale: 0.5 });
  B.add('mulch', new THREE.BoxGeometry(2 * h - 0.2, 0.05, 2 * h - 0.2), M(x, y + H - 0.12, z), { uvScale: 0.6 });
}

// ------------------------------------------------------------------ build
let CACHE = null;
export async function build(THREE_, ctx) {
  const phase = ctx.time || 'day';
  if (!CACHE) CACHE = { geo: buildGeo(ctx), mats: {} };
  return assemble(CACHE.geo, phase, ctx);
}

function buildGeo(ctx) {
  const t0 = performance.now();
  const H = ctx.terrain ? terrainGrid(ctx.terrain) : (x, z) => ctx.sampleGround(x, z);
  const pave = (x, z) => H(x, z) + slabLift(x, z, 'pave');
  const B = new Batcher();
  // trees: positions per variant, grates under the paved ones
  const VAR = 4, lists = Array.from({ length: VAR }, () => []), grates = [];
  const all = [...PLANES, ...BANCROFT];
  all.forEach(([x, z, g, s], i) => {
    const R = rng(i * 31 + 7), y = H(x, z), sc = s * (0.92 + R() * 0.16);
    lists[i % VAR].push(M(x, y, z, R() * Math.PI * 2, sc, sc * (0.95 + R() * 0.1), sc));
    if (g) grates.push([x, z, pave(x, z)]);
  });
  // grates: one textured quad each, 1.5 m, just over the paving
  const gp = [], guv = [];
  for (const [x, z, y] of grates) {
    const h = 0.75, Y = y + 0.012;
    gp.push(x - h, Y, z - h, x - h, Y, z + h, x + h, Y, z + h, x - h, Y, z - h, x + h, Y, z + h, x + h, Y, z - h);
    guv.push(0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1);
  }
  const grateG = new THREE.BufferGeometry();
  grateG.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); grateG.setAttribute('uv', new THREE.Float32BufferAttribute(guv, 2)); grateG.computeVertexNormals();

  for (const [x, z] of KIOSKS) kiosk(B, x, z, pave(x, z), Math.PI / 2);
  TABLES.forEach(([x, z, a, c], k) => clubTable(B, x, z, pave(x, z), a, c, k));
  const lamp = lampPost(4.1), lampPos = [];
  for (const [x, z] of LAMPS) { const y = pave(x, z); B.add('lampPost', lamp.post, M(x, y, z), { uv: false }); B.add('lampGlass', lamp.glass, M(x, y, z), { uv: false }); lampPos.push([x, y + 3.8, z]); }
  for (const [x, z, a] of BENCHES) bench(B, x, z, pave(x, z), a);
  for (const [x, z] of BINS) bin(B, x, z, pave(x, z));
  for (const [x, z, a, n] of RACKS) rack(B, x, z, pave(x, z), a, n);
  CAFE.forEach(([x, z, k]) => cafe(B, x, z, pave(x, z), k));
  bearColumn(B, BEAR[0], BEAR[1], pave(BEAR[0], BEAR[1]) - 0.1, BEAR[2]);
  satherGate(B, GATE[0], GATE[1], H(GATE[0], GATE[1] + 0.6) + 0.02);
  // brick overlays on the walk's paving: the apron under and south of Sather Gate, the Lower Sproul brick field
  const overlay = (key, x0, x1, z0, z1, size) => {
    const n = Math.max(1, Math.ceil((x1 - x0) / 1.5)), m = Math.max(1, Math.ceil((z1 - z0) / 1.5)), pos = [], uv = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
      const xa = x0 + (x1 - x0) * i / n, xb = x0 + (x1 - x0) * (i + 1) / n, za = z0 + (z1 - z0) * j / m, zb = z0 + (z1 - z0) * (j + 1) / m;
      for (const [x, z] of [[xa, za], [xa, zb], [xb, zb], [xa, za], [xb, zb], [xb, za]]) { pos.push(x, pave(x, z) + 0.018, z); uv.push(x / size, -z / size); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    if (!B.parts.has(key)) B.parts.set(key, []); B.parts.get(key).push(g);
  };
  overlay('apron', -157.2, -139.9, 200.7, 205.6, 1.6);
  overlay('lowerBrick', -229.3, -207.8, 296.8, 340.6, 4.8);
  for (const [x, z, h, Hh] of PLANTERS) {
    const y = pave(x, z) - 0.05; planterBox(B, x, z, y, h, Hh);
    const R = rng(Math.round(x * 13 + z));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + R(), r = h * 0.55; B.add('shrub', shrubMound(i + 1, 1), M(x + Math.cos(a) * r, y + Hh - 0.1, z + Math.sin(a) * r, R() * 6, 0.7, 0.55, 0.7), { uvScale: 0.8 }); }
  }
  BED_SHRUBS.forEach(([x, z, k], i) => B.add('shrub', shrubMound(i + 5, 1), M(x, H(x, z) + 0.02, z, i * 1.3, k, k * 0.75, k), { uvScale: 0.8 }));
  for (const [x, z, r] of ROUND) {
    const y = pave(x, z) - 0.05;
    const ring = new THREE.CylinderGeometry(r + 0.25, r + 0.25, 0.75, 32, 1, true), inner = new THREE.CylinderGeometry(r, r, 0.75, 32, 1, true).scale(-1, 1, -1);
    const top = new THREE.RingGeometry(r, r + 0.25, 32).rotateX(-Math.PI / 2).translate(0, 0.375, 0);
    for (const g of [ring, inner, top]) B.add('conc', g, M(x, y + 0.1, z), { uvScale: 0.5 });
    B.add('mulch', new THREE.CircleGeometry(r, 24).rotateX(-Math.PI / 2), M(x, y + 0.4, z), { uvScale: 0.6 });
    for (let i = 0; i < 7; i++) { const a = i * 0.9, rr = r * 0.62; B.add('shrub', shrubMound(i + 3, 1), M(x + Math.cos(a) * rr, y + 0.38, z + Math.sin(a) * rr, a, 0.8, 0.6, 0.8), { uvScale: 0.8 }); }
  }
  const variants = Array.from({ length: VAR }, (_, k) => planeLeafy(k + 1));
  const ms = Math.round(performance.now() - t0);
  return { B, lists, variants, grateG, lampPos, ms, nTrees: all.length };
}

function assemble(G, phase, ctx) {
  const NIGHT = phase === 'night', DUSK = phase === 'dusk';
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, color, o = {}) => { const t = ctx.texPair(name); return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.9, ...o }); };
  const banners = [0, 1, 2, 3].map((k) => { const t = bannerTex(k * 2 + 1); return std({ map: t, roughness: 0.8 }); });
  const mats = {
    kioskBoard: std({ map: flyerTex(11), roughness: 0.85 }),
    kioskFrame: std({ color: 0x23392f, metalness: 0.4, roughness: 0.55, envMap: env, envMapIntensity: 0.4 }),
    tableTop: std({ color: 0xd9d6cf, roughness: 0.7 }),
    cloth0: std({ color: 0x1d3d7a, roughness: 0.95 }), cloth1: std({ color: 0xf2f0ea, roughness: 0.95 }),
    cloth2: std({ color: 0x1b1b1d, roughness: 0.95 }), cloth3: std({ color: 0x8a1b2b, roughness: 0.95 }),
    sign0: banners[0], sign1: banners[1], sign2: banners[2], sign3: banners[3],
    chair: std({ color: 0x2a2b2d, roughness: 0.6, metalness: 0.3 }),
    frame: std({ color: 0xb9bcbf, metalness: 0.7, roughness: 0.35, envMap: env, envMapIntensity: 0.6 }),
    canopy0: std({ color: 0x24539c, roughness: 0.85 }), canopy1: std({ color: 0xfdb515, roughness: 0.85 }), canopy2: std({ color: 0xf2f2ee, roughness: 0.85 }),
    wood: tp('wood_cedar', 0xb8a890), iron: std({ color: 0x1e2224, metalness: 0.55, roughness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    bin: std({ color: 0x2c3a30, roughness: 0.6, metalness: 0.3 }),
    steel: std({ color: 0x9a9ea2, metalness: 0.75, roughness: 0.4, envMap: env, envMapIntensity: 0.7 }),
    umbWhite: std({ color: 0xefeee8, roughness: 0.85, side: THREE.DoubleSide }), umbBlue: std({ color: 0x1d3d7a, roughness: 0.85, side: THREE.DoubleSide }),
    lampPost: std({ color: 0x17191a, metalness: 0.5, roughness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    lampGlass: std({ color: 0xf2ecd8, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 3.0 : DUSK ? 1.6 : 0.06, roughness: 0.3 }),
    granite: tp('beaux_arts_granite', 0xe0dcd4), gilt: std({ map: giltTex(), color: 0xffffff, metalness: 0.75, roughness: 0.35, envMap: env, envMapIntensity: 1.0 }),
    conc: tp('light_concrete', 0xdedad2), mulch: std({ color: 0x5a4330, roughness: 1 }),
    shrub: tp('foliage_oak', 0x7d9868, { roughness: 1 }),
    graniteDark: tp('beaux_arts_granite', 0xc4c0b8), bronze: tp('copper_patina', 0x9fc8b8, { metalness: 0.5, roughness: 0.5, envMap: env, envMapIntensity: 0.6 }),
    grille: std({ map: grilleTex(), color: 0x9fc8b8, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5, envMap: env, envMapIntensity: 0.6 }),
    archGrille: std({ map: archGrilleTex(), color: 0x9fc8b8, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5, envMap: env, envMapIntensity: 0.6 }),
    globe: std({ color: 0xf4f1e8, emissive: 0xfff0d0, emissiveIntensity: NIGHT ? 2.6 : DUSK ? 1.4 : 0.05, roughness: 0.25 }),
    apron: std({ map: brickTex(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }),
    lowerBrick: std({ map: bandBrickTex(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }),
  };
  const root = new THREE.Group(); root.name = 'area_sproulplaza';
  let tris = G.B.build(mats, root);
  // trees: instanced, four variants
  const bark = tp('bark_pale', 0xd8d2c4, { roughness: 0.85 });
  const leaf = tp('foliage_london_plane', 0xf4ffc8, { roughness: 1, flatShading: true });
  leaf.color.setRGB(1.25, 1.42, 0.95);   // the planes are a light yellow-green in leaf (refs 058, 060), lighter than the oaks
  G.variants.forEach((v, k) => {
    const L = G.lists[k]; if (!L.length) return;
    for (const [g, m, nm] of [[v.bark, bark, 'bark'], [v.leaf, leaf, 'leaf']]) {
      const im = new THREE.InstancedMesh(g, m, L.length); L.forEach((mx, i) => im.setMatrixAt(i, mx));
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.name = 'sproulplaza_plane_' + nm + k; root.add(im);
      tris += g.attributes.position.count / 3 * L.length;
    }
  });
  const grate = new THREE.Mesh(G.grateG, std({ map: grateTex(), roughness: 0.7, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }));
  grate.name = 'sproulplaza_grates'; grate.userData.noShadow = true; root.add(grate); tris += G.grateG.attributes.position.count / 3;
  root.traverse((o) => { if (o.isMesh && !o.name.startsWith('sproulplaza')) o.name = 'sproulplaza_' + o.name.replace(/^doe_/, ''); });
  // night: a few warm point lights (placeholders for the map's lamp pool)
  if (NIGHT || DUSK) for (const k of [2, 9, 16, 20]) { const p = G.lampPos[k]; if (!p) continue; const l = new THREE.PointLight(0xffd29a, 6, 18, 2); l.position.set(...p); root.add(l); }
  root.userData.triangles = Math.round(tris);
  console.log('[area_sproulplaza] triangles', Math.round(tris), 'trees', G.nTrees, 'geometry ms', G.ms);
  return root;
}
