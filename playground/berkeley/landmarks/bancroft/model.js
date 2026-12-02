// The Bancroft Library / Doe Annex, UC Berkeley (Arthur Brown Jr., 1949-50; seismic renovation and rooftop penthouses 2008)
// opus model. Frame: the Doe opus frame (campus grid, 16.28 deg): u east along Doe's north facade, v south, y = absolute height.
// Origin = Doe's NW corner (-191.6, -42.3). The annex stands east of Doe's main body. Sources and rounds: NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { M, clean, boxUV, instanced } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js';
import { sashTex, corrugatedTex, louvreTex } from './tex.js';

// ------------------------------------------------------------------ frame
const P0 = [-191.6, -42.3], TH = Math.atan2(0.2803, 0.9596), CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ------------------------------------------------------------------ dimensions (m): aerial (eaves, hip ring, penthouses), ref02/ref03 (heights, bays)
const B = { u0: 78.0, u1: 111.5, v0: 15.5, v1: 73.0 };          // main block, wall faces (ref02: 34 m across the north face)
const WING = { u0: 74.5, u1: 78.0, v0: 19.0, v1: 73.0 };        // full-height west wing, set back from the north face (ref02)
const LINK = { u0: 66.1, u1: 74.5, v0: 20.6, v1: 73.0, top: 53.0 }; // lower link to Doe's main body (Doe opus ends at u 66.1)
const E = 59.4;                    // top of the attic cornice = roof eave (ref03 ray: 10.9 m above the 48.56 m eye at 74.8 m)
const ATT = { y0: 56.75, y1: 58.55, w: 0.95 };           // attic windows (15 across the 28.6 m centre of the north face)
const UP = { y0: 50.9, y1: 53.9, w: 1.6 }, LO = { y0: 46.5, y1: 49.5, w: 1.6 }, GF = { y0: 42.9, y1: 45.0, w: 1.3 };
const ROOF_D = 9.5, PITCH = 23 * Math.PI / 180, RTOP = E + ROOF_D * Math.tan(PITCH);
const PENT = [{ u0: 88.6, u1: 96, v0: 29, v1: 66, top: 66.0 }, { u0: 96, u1: 100.2, v0: 33, v1: 62, top: 65.4 }];

export const footprint = [[71.6, B.v0 - 1.0], [B.u1 + 1.0, B.v0 - 1.0], [B.u1 + 1.0, B.v1 + 1.0], [LINK.u0, B.v1 + 1.0], [LINK.u0, LINK.v0], [71.6, LINK.v0]].map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 41.2;
// the old map's annex is a world-aligned box (x -123..-64, z -54..13) that sticks out of the real, rotated footprint:
// remove its remainder too (east of Doe opus's footprint so Doe's own old geometry is not touched)
export const carveRegions = [{ poly: [[-123.0, -54.0], [-64.0, -54.0], [-64.0, 13.0], [-106.6, 13.0], [-123.0, -43.2]], aboveY: 41.2, layers: ['zone', 'props'] }];

class Geo {
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { const c = clean(g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); }
  build(mats, group) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'bancroft_' + k; m.castShadow = k !== 'glass' && k !== 'glassLit'; m.receiveShadow = true;
      group.add(m); tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}

export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'bancroft_opus';
  root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1949), G = new Geo();
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));
  const base = Math.min(gnd(B.u0, B.v0), gnd(B.u1, B.v0), gnd(B.u1, B.v1), gnd(B.u0, B.v1)) - 1.0;

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return new THREE.MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, color, roughness: 0.85, ...o }); };
  const corr = corrugatedTex(); corr.repeat.set(0.25, 0.25);
  const glassMat = (lit) => new THREE.MeshStandardMaterial({ map: sashTex(3, 4, { seed: lit ? 5 : 3 }), roughness: 0.25, metalness: 0.2, envMap: env, envMapIntensity: 0.6,
    emissive: lit ? 0xffffff : 0x000000, emissiveMap: lit ? sashTex(3, 4, { lit: true }) : null, emissiveIntensity: lit ? (NIGHT ? 1.3 : DUSK ? 0.7 : 0.0) : 0 });
  const mats = {
    wall: tp('path_light', 1 / 4, 0xffffff),
    trim: tp('path_light', 1 / 2, 0xfbfaf6, { roughness: 0.75 }),
    reveal: tp('path_light', 1 / 2, 0xd9d8d3),
    roof: tp('terracotta_tile', 1 / 2.5, 0xcdb2a6, { roughness: 0.8 }),
    flat: tp('flat_gravel_roof', 1 / 4, 0xc0bdb6),
    metal: new THREE.MeshStandardMaterial({ map: corr, color: 0xd5d9dc, roughness: 0.45, metalness: 0.55, envMap: env, envMapIntensity: 0.7 }),
    louvre: new THREE.MeshStandardMaterial({ map: louvreTex(), roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    link: tp('path_light', 1 / 4, 0xe8e7e2),
    skylight: new THREE.MeshStandardMaterial({ color: 0x8ea4b0, roughness: 0.15, metalness: 0.4, envMap: env, envMapIntensity: 1.0 }),
    sash: new THREE.MeshStandardMaterial({ color: 0xeeece6, roughness: 0.55 }),
    glass: glassMat(false), glassLit: glassMat(true),
  };

  // ---------------------------------------------------------------- facades
  // A facade runs p0 -> p1 counter-clockwise in plan; its local frame has its origin at p1, x towards p0, y up, z outward.
  function facadeFrame(p0, p1) {
    const d = new THREE.Vector3(p1[0] - p0[0], 0, p1[1] - p0[1]).normalize(), X = d.clone().negate(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3().crossVectors(X, Y);
    return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(p1[0], 0, p1[1]);
  }
  const win = [];                                     // [frame, s, y0, y1, w, kind]
  // rows: [{y0, y1, w, n, pitch, kind, gf}] - n windows at `pitch`, centred on the face (the end bays stay blank, ref02)
  function facade(p0, p1, { rows = [], yb, yt, bands = [], corners = true }) {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), F = facadeFrame(p0, p1);
    const at = (s) => { const t = 1 - s / L; return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]; };   // facade s -> plan (u, v)
    const holes = [];
    for (const row of rows) {
      for (let i = 0; i < row.n; i++) {
        const s = L / 2 + (i - (row.n - 1) / 2) * row.pitch;
        if (row.gf) { const [u, v] = at(s); if (gnd(u, v) > row.y0 + 0.25) continue; }
        holes.push([s, row.y0, row.y1, row.w]); win.push([F, s, row.y0, row.y1, row.w, row.kind]);
      }
    }
    const shape = new THREE.Shape([new THREE.Vector2(0, yb), new THREE.Vector2(L, yb), new THREE.Vector2(L, yt), new THREE.Vector2(0, yt)]);
    for (const [s, y0, y1, w] of holes) shape.holes.push(new THREE.Path([new THREE.Vector2(s - w / 2, y0), new THREE.Vector2(s - w / 2, y1), new THREE.Vector2(s + w / 2, y1), new THREE.Vector2(s + w / 2, y0)]));
    G.add('wall', new THREE.ShapeGeometry(shape), F);
    // bands [y0, y1, projection]: they run past both ends by their projection so the corners close
    for (const [y0, y1, pr] of bands) if (y0 >= yb - 0.01) G.add('trim', new THREE.BoxGeometry(L + 2 * pr, y1 - y0, pr).translate(L / 2, (y0 + y1) / 2, pr / 2), F, true);
    // flat corner quoin strips (the corners read as slightly proud strips in ref02)
    if (corners) for (const s of [0.3, L - 0.3]) G.add('trim', new THREE.BoxGeometry(0.6, 55.45 - Math.max(yb, 42.6), 0.08).translate(s, (55.45 + Math.max(yb, 42.6)) / 2, 0.04), F, true);
    // channelled rustication in the blank end bays of the two main storeys (ref02: horizontal joints every ~0.6 m)
    const r0 = rows.find((r) => r.kind === 'lo');
    if (corners && r0 && r0.n > 1) {
      const e = L / 2 - (r0.n - 1) / 2 * r0.pitch - r0.w / 2 - 0.45;
      if (e > 1.2) for (let y = 46.5; y < 55.3; y += 0.6) for (const s0 of [0.6, L - e]) G.add('trim', new THREE.BoxGeometry(e - 0.6, 0.05, 0.03).translate(s0 + (e - 0.6) / 2, y, 0.015), F, true);
    }
  }
  const yb = base, BODY = 56.3, AT = 1.5;                       // body cornice top; attic set back 1.5 m on every side (ref02 corners)
  const bodyBands = [[42.3, 42.6, 0.12], [45.6, 45.9, 0.14], [55.45, 55.7, 0.2], [55.7, 55.95, 0.36], [55.95, BODY, 0.55]];
  const atticBands = [[58.75, 58.95, 0.18], [58.95, 59.15, 0.36], [59.15, E, 0.55]];
  const body = (n, pitch) => [{ ...GF, n, pitch, gf: true, kind: 'gf' }, { ...LO, n, pitch, kind: 'lo' }, { ...UP, n, pitch, kind: 'up' }];
  const att = (n, pitch) => [{ ...ATT, n, pitch, kind: 'attic' }];
  const ring = (o) => [[B.u0 + o, B.v0 + o], [B.u1 - o, B.v0 + o], [B.u1 - o, B.v1 - o], [B.u0 + o, B.v1 - o]];
  const [N0, N1, S1, S0] = ring(0), [a0, a1, a2, a3] = ring(AT);
  facade(N0, N1, { rows: body(10, 2.86), yb, yt: BODY, bands: bodyBands });               // north: 10 bays (ref02)
  facade(N1, S1, { rows: body(17, 2.89), yb, yt: BODY, bands: bodyBands });               // east: 17 bays (ref03 / aerial)
  facade(S1, S0, { rows: body(10, 2.86), yb, yt: BODY, bands: bodyBands });               // south
  facade(S0, N0, { yb, yt: BODY, bands: bodyBands });                                      // west: blind (the link and the west wing stand against it)
  facade(a0, a1, { rows: att(15, 1.907), yb: BODY - 0.1, yt: E, bands: atticBands, corners: false });   // attic: 3 small windows per 2 bays
  facade(a1, a2, { rows: att(26, 1.927), yb: BODY - 0.1, yt: E, bands: atticBands, corners: false });
  facade(a2, a3, { rows: att(15, 1.907), yb: BODY - 0.1, yt: E, bands: atticBands, corners: false });
  facade(a3, a0, { yb: BODY - 0.1, yt: E, bands: atticBands, corners: false });
  // low parapet on the body cornice in front of the attic, and the gravel ledge behind it
  {
    const pts = ring(-0.25), h = 0.75;
    for (let k = 0; k < 4; k++) { const a = pts[k], b = pts[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      G.add('trim', new THREE.BoxGeometry(L + 0.3, h, 0.3).rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, BODY + h / 2, (a[1] + b[1]) / 2), null, true); }
    G.add('flat', new THREE.PlaneGeometry(B.u1 - B.u0, B.v1 - B.v0).rotateX(-Math.PI / 2).translate((B.u0 + B.u1) / 2, BODY + 0.02, (B.v0 + B.v1) / 2));
  }
  // west wing: full height, its north face 3.5 m behind the main face (ref02: the stepped piece between Bancroft and Doe)
  {
    const W = WING, p = [[W.u0, W.v0], [W.u1, W.v0], [W.u1, W.v1], [W.u0, W.v1]];
    facade(p[0], p[1], { rows: [...body(1, 1), ...att(1, 1)], yb, yt: E - 0.4, bands: [...bodyBands.slice(0, 2), [E - 0.6, E - 0.4, 0.4]] });
    facade(p[3], p[0], { rows: att(Math.floor((W.v1 - W.v0 - 2) / 1.927), 1.927), yb: LINK.top - 0.2, yt: E - 0.4, bands: [[E - 0.6, E - 0.4, 0.4]], corners: false });
    G.add('flat', new THREE.PlaneGeometry(W.u1 - W.u0, W.v1 - W.v0).rotateX(-Math.PI / 2).translate((W.u0 + W.u1) / 2, E - 0.4, (W.v0 + W.v1) / 2));
    // a short hipped tile roof over it (ref02 shows tiles stepping down beside the attic)
    const g = new THREE.BufferGeometry(), r0 = E - 0.4, r1 = r0 + 1.5, u0 = W.u0 - 0.5, u1 = W.u1, v0 = W.v0 - 0.5, v1 = W.v1;
    const P = [[u0, r0, v0], [u1, r0, v0], [u1, r1, v0 + 3.5], [u0 + 2.0, r1, v0 + 3.5], [u0 + 2.0, r1, v1], [u0, r0, v1]];
    const pos = []; for (const i of [0, 2, 1, 0, 3, 2, 0, 5, 4, 0, 4, 3]) pos.push(...P[i]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); G.add('roof', g, null, true);
  }

  // window openings: reveals, sash, sill; architraves and cornices over the two main storeys
  const winLists = { glass: [], glassLit: [] };
  for (const [F, s, y0, y1, w, kind] of win) {
    const h = y1 - y0, dp = 0.34, yc = (y0 + y1) / 2;
    G.add('reveal', new THREE.PlaneGeometry(dp, h).rotateY(Math.PI / 2).translate(s - w / 2, yc, -dp / 2), F);
    G.add('reveal', new THREE.PlaneGeometry(dp, h).rotateY(-Math.PI / 2).translate(s + w / 2, yc, -dp / 2), F);
    G.add('reveal', new THREE.PlaneGeometry(w, dp).rotateX(Math.PI / 2).translate(s, y1, -dp / 2), F);
    G.add('reveal', new THREE.PlaneGeometry(w, dp).rotateX(-Math.PI / 2).translate(s, y0, -dp / 2), F);
    const lit = R() < (kind === 'attic' ? 0.25 : 0.42);
    winLists[lit ? 'glassLit' : 'glass'].push(new THREE.Matrix4().multiplyMatrices(F, new THREE.Matrix4().makeTranslation(s, yc, -dp).multiply(new THREE.Matrix4().makeScale(w, h, 1))));
    G.add('trim', new THREE.BoxGeometry(w + 0.24, 0.09, 0.2).translate(s, y0 - 0.045, 0.1), F, true);       // sill
    // white steel sash bars in front of the glass (3 x 4 lights, a heavier meeting rail; attic 2 x 2)
    const [nc, nr] = kind === 'attic' ? [2, 2] : kind === 'gf' ? [2, 3] : [3, 4], zb = -dp + 0.035;
    for (let i = 1; i < nc; i++) G.add('sash', new THREE.BoxGeometry(0.05, h, 0.05).translate(s - w / 2 + w * i / nc, yc, zb), F);
    for (let j = 1; j < nr; j++) G.add('sash', new THREE.BoxGeometry(w, j === nr / 2 ? 0.09 : 0.05, 0.05).translate(s, y0 + h * j / nr, zb), F);
    for (const sx of [s - w / 2 + 0.04, s + w / 2 - 0.04]) G.add('sash', new THREE.BoxGeometry(0.08, h, 0.07).translate(sx, yc, zb), F);
    for (const sy of [y0 + 0.04, y1 - 0.04]) G.add('sash', new THREE.BoxGeometry(w, 0.08, 0.07).translate(s, sy, zb), F);
    if (kind === 'lo' || kind === 'up') {
      for (const sx of [s - w / 2 - 0.07, s + w / 2 + 0.07]) G.add('trim', new THREE.BoxGeometry(0.14, h + 0.14, 0.06).translate(sx, yc + 0.07, 0.03), F, true);
      G.add('trim', new THREE.BoxGeometry(w + 0.28, 0.14, 0.06).translate(s, y1 + 0.07, 0.03), F, true);
      if (kind === 'lo') G.add('trim', new THREE.BoxGeometry(w + 0.6, 0.16, 0.22).translate(s, y1 + 0.42, 0.11), F, true);   // little cornice over the lower tier
    }
  }

  // ---------------------------------------------------------------- link to Doe (lower flat-roofed block with skylights)
  {
    const L = LINK, h = L.top - base;
    G.add('link', new THREE.BoxGeometry(L.u1 - L.u0 + 0.2, h, L.v1 - L.v0).translate((L.u0 + L.u1) / 2, base + h / 2, (L.v0 + L.v1) / 2), null, true);
    G.add('trim', new THREE.BoxGeometry(L.u1 - L.u0 + 0.6, 0.35, L.v1 - L.v0 + 0.6).translate((L.u0 + L.u1) / 2, L.top + 0.1, (L.v0 + L.v1) / 2), null, true);
    for (let v = L.v0 + 4; v < L.v1 - 4; v += 6.5) G.add('skylight', new THREE.CylinderGeometry(0.01, 2.2, 1.0, 4, 1).rotateY(Math.PI / 4).scale(0.9, 1, 1.2).translate((L.u0 + L.u1) / 2, L.top + 0.75, v + 2), null);
  }

  // ---------------------------------------------------------------- hip roof ring (terracotta) round a flat centre, hip caps
  {
    const o = 0.6, U0 = B.u0 + 1.5 - o, U1 = B.u1 - 1.5 + o, V0 = B.v0 + 1.5 - o, V1 = B.v1 - 1.5 + o, D = ROOF_D + o, I = [U0 + D, U1 - D, V0 + D, V1 - D];
    const outer = [[U0, V0], [U1, V0], [U1, V1], [U0, V1]], inner = [[I[0], I[2]], [I[1], I[2]], [I[1], I[3]], [I[0], I[3]]];
    const pos = [], uv = [], slope = D / Math.cos(PITCH);
    for (let k = 0; k < 4; k++) {
      const a = outer[k], b = outer[(k + 1) % 4], c = inner[(k + 1) % 4], d = inner[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const P = [[a[0], E, a[1]], [b[0], E, b[1]], [c[0], RTOP, c[1]], [d[0], RTOP, d[1]]];
      const dirx = (b[0] - a[0]) / L, dirz = (b[1] - a[1]) / L, sx = (p) => (p[0] - a[0]) * dirx + (p[2] - a[1]) * dirz;
      const Uv = P.map((p, i) => [sx(p), i < 2 ? 0 : slope]);
      for (const i of [0, 2, 1, 0, 3, 2]) { pos.push(...P[i]); uv.push(...Uv[i]); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    G.add('roof', g);
    G.add('flat', new THREE.PlaneGeometry(I[1] - I[0], I[3] - I[2]).rotateX(-Math.PI / 2).translate((I[0] + I[1]) / 2, RTOP - 0.05, (I[2] + I[3]) / 2));
    G.add('trim', new THREE.BoxGeometry(U1 - U0, 0.12, V1 - V0).translate((U0 + U1) / 2, E - 0.06, (V0 + V1) / 2), null, true);    // soffit
    // barrel-tile ribs (cover tiles) running up each slope, every 0.3 m, stopping at the hips
    const rib = new THREE.CylinderGeometry(0.085, 0.085, 1, 6, 1, true), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
    for (let k = 0; k < 4; k++) {
      const a = outer[k], b = outer[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, ix = -dz, iz = dx;   // inward normal
      const dir = new THREE.Vector3(ix * Math.cos(PITCH), Math.sin(PITCH), iz * Math.cos(PITCH)); q.setFromUnitVectors(up, dir);
      for (let t = 0.2; t < L - 0.1; t += 0.3) {
        const hz = Math.min(t, L - t, D) - 0.05; if (hz < 0.2) continue;
        const len = hz / Math.cos(PITCH), c = new THREE.Vector3(a[0] + dx * t + ix * hz / 2, E + hz * Math.tan(PITCH) / 2 + 0.03, a[1] + dz * t + iz * hz / 2);
        G.add('roof', rib, new THREE.Matrix4().compose(c, q, new THREE.Vector3(1, len, 1)));
      }
      G.add('roof', new THREE.CylinderGeometry(0.1, 0.1, L, 6, 1, true).rotateZ(Math.PI / 2), new THREE.Matrix4().makeRotationY(-Math.atan2(dz, dx)).setPosition((a[0] + b[0]) / 2, E + 0.06, (a[1] + b[1]) / 2));   // eave course
    }
    for (let k = 0; k < 4; k++) {                                     // hip caps (rounded ridge tiles)
      const a = new THREE.Vector3(outer[k][0], E + 0.05, outer[k][1]), b = new THREE.Vector3(inner[k][0], RTOP + 0.05, inner[k][1]), L = a.distanceTo(b);
      const cap = new THREE.CylinderGeometry(0.13, 0.13, L, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
      const m = new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
      m.setPosition(a.clone().lerp(b, 0.5)); G.add('roof', cap, m);
    }
    for (const [ia, ib] of [[0, 1], [1, 2], [2, 3], [3, 0]]) {        // parapet curb round the flat centre
      const a = inner[ia], b = inner[ib], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      G.add('trim', new THREE.BoxGeometry(L + 0.3, 0.3, 0.3).rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, RTOP + 0.1, (a[1] + b[1]) / 2), null, true);
    }
  }
  // ---------------------------------------------------------------- 2008 penthouses: grey ribbed metal boxes with louvres
  for (const p of PENT) {
    const h = p.top - RTOP + 0.2;
    G.add('metal', new THREE.BoxGeometry(p.u1 - p.u0, h, p.v1 - p.v0).translate((p.u0 + p.u1) / 2, RTOP - 0.2 + h / 2, (p.v0 + p.v1) / 2), null, true);
    G.add('trim', new THREE.BoxGeometry(p.u1 - p.u0 + 0.2, 0.18, p.v1 - p.v0 + 0.2).translate((p.u0 + p.u1) / 2, p.top + 0.05, (p.v0 + p.v1) / 2), null, true);
    for (let v = p.v0 + 4; v < p.v1 - 3; v += 9) for (const [uu, ry] of [[p.u1 + 0.02, Math.PI / 2], [p.u0 - 0.02, -Math.PI / 2]]) G.add('louvre', new THREE.PlaneGeometry(2.6, 1.3).rotateY(ry).translate(uu, p.top - 1.4, v));
    for (const [vv, ry] of [[p.v0 - 0.02, Math.PI], [p.v1 + 0.02, 0]]) G.add('louvre', new THREE.PlaneGeometry(2.6, 1.3).rotateY(ry).translate((p.u0 + p.u1) / 2, p.top - 1.4, vv));
  }
  // rooftop vent and railings (ref02: a small vent cap on the north-east hip)
  G.add('metal', new THREE.CylinderGeometry(0.35, 0.45, 0.9, 10).translate(B.u1 - 6, E + 3.0, B.v0 + 7), null, true);

  // ---------------------------------------------------------------- assemble
  let tris = G.build(mats, root);
  const quad = new THREE.PlaneGeometry(1, 1);
  for (const k of ['glass', 'glassLit']) if (winLists[k].length) { const im = instanced(quad, mats[k], winLists[k], 'bancroft_' + k); im.receiveShadow = true; root.add(im); tris += 2 * winLists[k].length; }
  root.updateMatrixWorld(true);
  window.__bancroftInfo = { tris: Math.round(tris), windows: win.length, base };
  console.log('[bancroft opus] triangles ~', Math.round(tris), 'windows', win.length, 'base', base.toFixed(2));
  return root;
}
