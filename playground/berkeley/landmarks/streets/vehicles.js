// Low-poly parked cars and park benches for the streets module. Geometry only (no materials), built from plain
// arrays so it is cheap.  Car frame: +x = front, y up, z = across.  Bench frame: +x = the way the sitter faces, z = long axis.
import * as THREE from 'three';

class Acc {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, col) { this.p.push(...a, ...b, ...c); if (col) for (let i = 0; i < 3; i++) this.c.push(col[0], col[1], col[2]); }
  // quad a,b,c,d; wound so that its normal points away from `centre` (all parts here are convex)
  quad(a, b, c, d, centre, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const o = [(a[0] + c[0]) / 2 - centre[0], (a[1] + c[1]) / 2 - centre[1], (a[2] + c[2]) / 2 - centre[2]];
    if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] >= 0) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
    else { this.tri(a, c, b, col); this.tri(a, d, c, col); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}
// a box with a different rectangle at the top: bottom (x0..x1, z0..z1 at y0), top (X0..X1, Z0..Z1 at y1); the bottom face is left out
function frustum(A, y0, x0, x1, z0, z1, y1, X0, X1, Z0, Z1, { sides = true, top = true, col = null, sideCol = null } = {}) {
  const b = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], t = [[X0, y1, Z0], [X1, y1, Z0], [X1, y1, Z1], [X0, y1, Z1]];
  const c = [(x0 + x1 + X0 + X1) / 4, (y0 + y1) / 2, (z0 + z1 + Z0 + Z1) / 4];
  if (sides) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; A.quad(b[i], b[j], t[j], t[i], c, sideCol || col); }
  if (top) A.quad(t[0], t[1], t[2], t[3], c, col);
}
// wheel: a flat hexagon on the car's side (axis along z), 4 triangles; its bottom edge touches the ground
function wheel(A, cx, cy, cz, r, out, col) {
  const R = r / 0.866, ring = [];
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ring.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]); }
  for (let k = 1; k < 5; k++) {
    const p = [[ring[0][0], ring[0][1], cz], [ring[k][0], ring[k][1], cz], [ring[k + 1][0], ring[k + 1][1], cz]];
    if (out > 0) A.tri(p[0], p[1], p[2], col); else A.tri(p[0], p[2], p[1], col);
  }
}

const GLASS = [0.07, 0.10, 0.14], TYRE = [0.22, 0.23, 0.25], LAMP_F = [0.95, 0.92, 0.80], LAMP_R = [0.55, 0.05, 0.05], SKIRT = [0.05, 0.05, 0.06];
// type table: L length, W width, wb wheelbase, wr wheel radius, y0 sill, y1 beltline, yr roof, cabin bottom x (rear, front), cabin top x (rear, front)
export const CAR_TYPES = {
  sedan:  { L: 4.65, W: 1.82, wb: 2.75, wr: 0.31, y0: 0.20, y1: 0.80, yr: 1.43, cb: [-1.62, 0.70], ct: [-1.05, 0.05], hood: 0.06 },
  hatch:  { L: 4.00, W: 1.75, wb: 2.50, wr: 0.30, y0: 0.20, y1: 0.80, yr: 1.46, cb: [-1.80, 0.55], ct: [-1.72, 0.00], hood: 0.05 },
  suv:    { L: 4.75, W: 1.92, wb: 2.85, wr: 0.37, y0: 0.27, y1: 1.00, yr: 1.74, cb: [-2.05, 0.85], ct: [-1.95, 0.20], hood: 0.05 },
  van:    { L: 5.05, W: 1.96, wb: 3.05, wr: 0.36, y0: 0.27, y1: 0.98, yr: 1.88, cb: [-2.40, 1.55], ct: [-2.35, 0.85], hood: 0.10 },
  pickup: { L: 5.35, W: 1.96, wb: 3.20, wr: 0.38, y0: 0.30, y1: 1.04, yr: 1.80, cb: [-0.35, 1.45], ct: [0.00, 0.85], hood: 0.05, bed: -0.45 },
};
export function carGeometries(type) {
  const T = CAR_TYPES[type], body = new Acc(), dark = new Acc();
  const hl = T.L / 2, hw = T.W / 2, ins = 0.07;
  // lower body (painted); the top face is the bonnet / boot lid
  frustum(body, T.y0, -hl, hl, -hw, hw, T.y1, -hl + T.hood + 0.04, hl - T.hood, -hw + ins, hw - ins);
  // cabin: roof is painted, glass all round
  const cw0 = hw - 0.10, cw1 = hw - 0.30;
  const cab = [T.y1, T.cb[0], T.cb[1], -cw0, cw0, T.yr, T.ct[0], T.ct[1], -cw1, cw1];
  frustum(body, ...cab, { sides: false });
  frustum(dark, ...cab, { top: false, col: GLASS });
  if (T.bed !== undefined) {   // pickup bed: a dark floor panel behind the cab
    dark.quad([T.cb[0] - 0.05, T.y1 + 0.01, -hw + 0.1], [T.bed - 1.6, T.y1 + 0.01, -hw + 0.1], [T.bed - 1.6, T.y1 + 0.01, hw - 0.1], [T.cb[0] - 0.05, T.y1 + 0.01, hw - 0.1], [0, 0, 0], SKIRT);
  }
  // sills / bumpers (dark band under the body) and lamps
  frustum(dark, T.y0 - 0.02, -hl - 0.02, hl + 0.02, -hw + 0.02, hw - 0.02, T.y0 + 0.15, -hl, hl, -hw + 0.03, hw - 0.03, { top: false, col: SKIRT });
  dark.quad([hl + 0.01, T.y1 - 0.22, -hw + 0.18], [hl + 0.01, T.y1 - 0.22, hw - 0.18], [hl + 0.01, T.y1 - 0.12, hw - 0.18], [hl + 0.01, T.y1 - 0.12, -hw + 0.18], [0, T.y1 - 0.17, 0], LAMP_F);
  dark.quad([-hl - 0.01, T.y1 - 0.22, -hw + 0.18], [-hl - 0.01, T.y1 - 0.22, hw - 0.18], [-hl - 0.01, T.y1 - 0.12, hw - 0.18], [-hl - 0.01, T.y1 - 0.12, -hw + 0.18], [0, T.y1 - 0.17, 0], LAMP_R);
  // wheels
  for (const ax of [T.wb / 2, -T.wb / 2]) for (const sg of [1, -1]) wheel(dark, ax, T.wr, sg * (hw + 0.012), T.wr, sg, TYRE);
  return { body: body.geometry(), dark: dark.geometry(), type: T };
}

// ---------------------------------------------------------------- bench
export const BENCH = { L: 1.8, D: 0.52, seat: 0.46, back: 0.88 };
export function benchGeometries(hasBack) {
  const wood = new Acc(), iron = new Acc();
  const hz = BENCH.L / 2;
  const box = (A, x0, x1, y0, y1, z0, z1) => frustum(A, y0, x0, x1, z0, z1, y1, x0, x1, z0, z1);
  box(wood, -0.26, 0.26, BENCH.seat - 0.05, BENCH.seat, -hz, hz);                              // seat
  if (hasBack) box(wood, -0.28, -0.24, BENCH.seat, BENCH.back, -hz + 0.03, hz - 0.03);         // backrest
  for (const z of [-hz + 0.10, hz - 0.10]) box(iron, -0.24, 0.24, -0.05, BENCH.seat - 0.05, z - 0.03, z + 0.03);   // end frames (solid)
  return { wood: wood.geometry(), iron: iron.geometry() };
}

// picnic table (frame as the bench: z = long axis): top board and two end frames
export function tableGeometry() {
  const A = new Acc();
  frustum(A, 0.70, -0.40, 0.40, -0.95, 0.95, 0.76, -0.40, 0.40, -0.95, 0.95);
  for (const z of [-0.78, 0.78]) frustum(A, -0.05, -0.34, 0.34, z - 0.04, z + 0.04, 0.70, -0.34, 0.34, z - 0.04, z + 0.04);
  return A.geometry();
}
