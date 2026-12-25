// [insp] chalet-kit inspector (?kitdbg=1, loaded by buildings2.js): "nothing floats" audit of every placed kit part,
// per-wall eave decisions and a debug overlay. Console / quickshot --eval:
//   kitDebug('E,N' | egid)        per wall: L, heights, normal, every probed position (ok / reason), emitted rafters / purlins
//                                 for the fix on and off; also draws the overlay for that building
//   kitAudit()                    every captured building, fix off and on: counts per part kind and failure type, worst list
//   kitLook(i)                    camera on the i-th worst offender of the last audit (red marker)
import * as THREE from 'three';
import { E0, N0 } from './geo.js?v=c1226k';
let F = null;
const COL = { rafter: 0xff8800, purlin: 0xffdd00, strut: 0xaa66ff, corbel: 0xaa66ff, chim: 0xff2222, dorm: 0xff44aa, eaveb: 0x00ccff, gutter: 0x0088ff, snow: 0xffffff, gable: 0x00ffaa, gablec: 0x00ffaa,
  slabW: 0x44ff44, slabC: 0x44ff44, door: 0x8888ff, doorC: 0x8888ff, garage: 0x8888ff, barn: 0x8888ff };
export function init(fns) { F = fns; }
const dumps = () => window.__kdump || [];
const kitS = () => { const m = new Map(); for (const c of window.buildings.kit.chunks.values()) for (const s of c.list) m.set(s.walls, s); return m; };
function find(q) {
  if (typeof q === 'number') return dumps().find((d) => d.egid === q);
  const [E, N] = String(q).split(',').map(Number); let best = null, bd = 1e9;
  for (const d of dumps()) { const dd = Math.hypot(d.E - E, d.N - N); if (dd < bd) { bd = dd; best = d; } }
  return best;
}
// buildings of the same chunk within 4 m (lean-tos and wings are often separate objects)
const bbOf = (d) => { if (d._bb) return d._bb; const P = d.pos; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < P.length; i += 3) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); } return (d._bb = [x0 - 4, z0 - 4, x1 + 4, z1 + 4]); };
function nbrs(d) {
  if (d._nb) return d._nb; const b = bbOf(d);
  return (d._nb = dumps().concat(window.__kgeo || []).filter((o) => o !== d && o.ox === d.ox && o.oz === d.oz && (() => { const q = bbOf(o); return !(q[0] > b[2] || q[2] < b[0] || q[1] > b[3] || q[3] < b[1]); })()));
}
// geometry probes of a captured building and its neighbours (chunk-local)
function geo(d) {
  if (d._g) return d._g;
  const all = [d, ...nbrs(d)], G = F.eaveGeo(all.map((o) => ({ P: o.pos, T: o.tn }))), W = [];
  for (const o of all) { const T = o.tn; for (let t = 0; t < T.length / 3; t++) if (Math.abs(T[3 * t + 1]) < 0.3) W.push([o.pos, 9 * t]); }
  // a wall triangle within tol of (x, y, z): distance to its plane and inside it (10 cm margin)
  G.onWall = (x, y, z, tol = 0.3, N = null) => {
    for (const [P, a] of W) {
      const ax = P[a], ay = P[a + 1], az = P[a + 2], ux = P[a + 3] - ax, uy = P[a + 4] - ay, uz = P[a + 5] - az, vx = P[a + 6] - ax, vy = P[a + 7] - ay, vz = P[a + 8] - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-6) continue; nx /= l; ny /= l; nz /= l;
      if (N && Math.abs(nx * N[0] + nz * N[2]) < 0.9) continue;
      const wx = x - ax, wy = y - ay, wz = z - az, dist = wx * nx + wy * ny + wz * nz; if (Math.abs(dist) > tol) continue;
      const px = wx - dist * nx, py = wy - dist * ny, pz = wz - dist * nz;
      const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, pu = px * ux + py * uy + pz * uz, pv = px * vx + py * vy + pz * vz, den = uu * vv - uv * uv;
      if (Math.abs(den) < 1e-9) continue;
      const s = (vv * pu - uv * pv) / den, t = (uu * pv - uv * pu) / den, m = 0.1 / Math.sqrt(Math.min(uu, vv));
      if (s > -m && t > -m && s + t < 1 + m) return true;
    }
    return false;
  };
  return (d._g = G);
}
const KIND = (k) => (k === 'winT' || k === 'winM' ? 'win' : k.startsWith('sh') ? null : k.startsWith('rail') || k === 'plinth' || k === 'band' || k === 'post' || k === 'bracket' || k === 'gwatt' ? null : k.startsWith('sh') || k.startsWith('win') ? 'win' : k);
// checks per instance: returns a failure name or null (+ severity m)
function check(G, k, O, Z, K, minY, Xa) {
  const at = (s, dy = 0) => [O[0] + Z[0] * s, O[1] + Z[1] * s + dy, O[2] + Z[2] * s];
  const roofIn = (p, lo, hi) => G.any(p[0], p[2], p[1] + lo, p[1] + hi);
  if (k === 'rafter' || k === 'purlin') {
    const len = (k === 'rafter' ? 1.2 : 1.4) + K[2], mid = at(len * 0.5), tip = at(len - 0.1);
    if (!G.onWall(O[0] - Z[0] * 0.05, O[1] - 0.4, O[2] - Z[2] * 0.05, 0.3)) return ['noWall', 3];
    if ([mid, tip].some((p) => G.inside(p[0], p[1] - 0.3, p[2]) || G.inside(p[0], p[1] - 1.0, p[2]))) return ['inside', 3];
    if (roofIn(mid, -2.0, -0.15) || roofIn(tip, -2.0, -0.15)) return ['onLowerRoof', 3];
    if (!roofIn(mid, -0.15, 0.6) || !roofIn(tip, -0.15, 0.6)) return ['notUnderRoof', 2];
    return null;
  }
  if (k === 'strut' || k === 'corbel') return G.onWall(O[0], O[1] - 0.5, O[2], 0.35) ? null : ['noWall', 2];
  if (k === 'chim' || k === 'dorm') return G.any(O[0], O[2], O[1] - 0.6, O[1] + 0.6) ? null : ['offRoof', 3];
  if (k === 'eaveb' || k === 'gutter' || k === 'snow' || k === 'gable' || k === 'gablec') return G.any(O[0] - Z[0] * 0.15, O[2] - Z[2] * 0.15, O[1] - 0.6, O[1] + 0.6) ? null : ['offRoof', 2];
  if (k === 'slabW' || k === 'slabC' || k === 'slabWc' || k === 'slabCc') {
    const D = 1.5 + K[2], f = at(D * 0.5);
    if (!G.onWall(O[0] - Z[0] * 0.05, O[1] + 0.5, O[2] - Z[2] * 0.05, 0.35) && !G.onWall(O[0] - Z[0] * 0.05, O[1] - 0.3, O[2] - Z[2] * 0.05, 0.35)) return ['noWall', 3];
    if (G.any(f[0], f[2], O[1] - 1.0, O[1] + 0.05)) return ['roofUnder', 2];
    if (G.inside(f[0], O[1] + 0.5, f[2])) return ['inside', 2];
    return null;
  }
  if (k === 'door' || k === 'doorC' || k === 'garage' || k === 'barn') return G.onWall(O[0], O[1] + 1.0, O[2], 0.35) ? null : ['noWall', 2];
  if (k === 'win') {
    if (!G.onWall(O[0], O[1] + 0.3, O[2], 0.35)) return ['noWall', 1];
    // [insp] the frame (lining 0.14 m beyond w) must stay on a wall parallel to it, at sill and head height
    const hw = (1 + K[0]) * 0.5 + 0.12, h = 1.2 + K[1], X = Xa;
    for (const s of [-hw, hw]) for (const dy of [0.05, h - 0.05]) if (!G.onWall(O[0] + X[0] * s - Z[0] * 0.05, O[1] + dy, O[2] + X[2] * s - Z[2] * 0.05, 0.15, Z)) return ['overrun', 2];
    return null;
  }
  return null;
}
function auditOne(d, S, fix, out) {
  const r = F.kitReplay(d, fix, nbrs(d)), S2 = { ...S, rafters: r.rafters, purlins: r.purlins };
  const keep = F.INSP.fix; F.INSP.fix = fix === true;
  let inst; try { inst = F.placeNow(window.buildings.kit.spec, S2, d.ox, d.oz); } finally { F.INSP.fix = keep; }
  const G = geo(d);
  for (const [key, a] of inst) {
    const k = KIND(key); if (!k) continue;
    for (let o = 0; o < a.length; o += 32) {
      const O = [a[o + 3] - d.ox, a[o + 7], a[o + 11] - d.oz], Z = [a[o + 8], a[o + 9], a[o + 10]], K = [a[o + 12], a[o + 13], a[o + 14]];
      const c = out.cnt[k] || (out.cnt[k] = { n: 0 }); c.n++;
      const f = check(G, k, O, Z, K, d.minY, [a[o], a[o + 1], a[o + 2]]); if (!f) continue;
      c[f[0]] = (c[f[0]] || 0) + 1; out.fail++;
      out.list.push({ k, why: f[0], sev: f[1], E: +(O[0] + d.ox + E0).toFixed(2), N: +(N0 - (O[2] + d.oz)).toFixed(2), y: +O[1].toFixed(2), bE: d.E, bN: d.N, egid: d.egid, Z: Z.map((v) => +v.toFixed(2)), K: K.map((v) => +v.toFixed(2)) });
    }
  }
}
window.kitAudit = (opt = {}) => {
  const S = kitS(), res = {};
  for (const fix of opt.modes || ['nomain', false, true]) {
    const out = { cnt: {}, fail: 0, list: [], bldg: 0 };
    const B = opt.box;
    for (const d of dumps()) { if (B && !(d.E > B[0] && d.E < B[2] && d.N > B[1] && d.N < B[3])) continue; const s = S.get(d.walls); if (!s) continue; out.bldg++; try { auditOne(d, s, fix, out); } catch (e) { out.err = (out.err || 0) + 1; out.lastErr = String(e); } }
    // worst: buildings by summed severity, one marker (the first failure) each
    const byB = new Map(); for (const f of out.list) { const k = f.bE + ',' + f.bN; const e = byB.get(k) || byB.set(k, { s: 0, f, kinds: {} }).get(k); e.s += f.sev; e.kinds[f.k + ':' + f.why] = (e.kinds[f.k + ':' + f.why] || 0) + 1; }
    out.worst = [...byB.values()].sort((p, q) => q.s - p.s).slice(0, opt.n || 12).map((e) => ({ score: e.s, ...e.f, kinds: e.kinds }));
    res[fix === 'nomain' ? 'orig' : fix ? 'after' : 'before'] = { bldg: out.bldg, fail: out.fail, err: out.err, lastErr: out.lastErr, cnt: out.cnt, worst: out.worst,
      list: opt.kinds ? out.list.filter((f) => opt.kinds.includes(f.k)).map((f) => [f.k, f.why, f.E, f.N, f.y, f.bE, f.bN]) : undefined };
  }
  window.__kitWorst = (res.after || res.before).worst;
  return res;
};
// ---- overlay ----
let grp = null;
function overlay() { if (!grp) { grp = new THREE.Group(); grp.name = 'kitdbg'; window.stage.scene.add(grp); } return grp; }
function line(a, b, col) { const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]); const m = new THREE.Line(g, new THREE.LineBasicMaterial({ color: col, depthTest: false })); m.renderOrder = 99; overlay().add(m); }
function dot(p, col, r = 0.12) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), new THREE.MeshBasicMaterial({ color: col, depthTest: false })); m.position.set(...p); m.renderOrder = 99; overlay().add(m); }
window.kitClear = () => { if (grp) { for (const c of [...grp.children]) { grp.remove(c); c.geometry.dispose(); } } };
window.kitDebug = (q, draw = true) => {
  const d = find(q); if (!d) return null;
  const S = kitS().get(d.walls), old = F.kitReplay(d, false, nbrs(d)), neu = F.kitReplay(d, true, nbrs(d)), nom = F.kitReplay(d, 'nomain', nbrs(d));
  if (draw && S) {
    window.kitClear();
    const ox = d.ox, oz = d.oz, W = (w, u) => [w.n0[0] * w.off + w.ts[0] * (w.u0 + u) + ox, w.n0[1] * w.off + w.ts[1] * (w.u0 + u) + oz];
    for (const w of S.walls) { const p = W(w, w.L / 2), y = d.minY + w.top * 0.6; line([p[0], y, p[1]], [p[0] + w.n[0] * 1.5, y, p[1] + w.n[1] * 1.5], 0x2266ff); }
    for (const dw of neu.kd) { const w = S.walls.find((x) => x.id === dw.id); if (!w) continue;
      for (const s of dw.s) { const p = W(w, s[0]); dot([p[0], s[1] === 'ok' ? s[3] : d.minY + w.top + 0.3, p[1]], s[1] === 'ok' ? 0x22ff22 : 0xffff00, 0.08); } }
    const S2 = { ...S, rafters: neu.rafters, purlins: neu.purlins }, inst = F.placeNow(window.buildings.kit.spec, S2, ox, oz);
    for (const [key, a] of inst) { const k = KIND(key), col = COL[k]; if (!col) continue;
      for (let o = 0; o < a.length; o += 32) { const O = [a[o + 3], a[o + 7], a[o + 11]]; line(O, [O[0] + a[o + 8] * 0.8, O[1] + a[o + 9] * 0.8, O[2] + a[o + 10] * 0.8], col); } }
    // the old (fix off) rafters, as red lines from the wall
    const So = { ...S, rafters: old.rafters, purlins: old.purlins }, io = F.placeNow(window.buildings.kit.spec, So, ox, oz);
    for (const key of ['rafter', 'purlin']) { const a = io.get(key) || []; for (let o = 0; o < a.length; o += 32) { const O = [a[o + 3], a[o + 7] + 0.05, a[o + 11]]; line(O, [O[0] + a[o + 8] * 1.2, O[1] + a[o + 9] * 1.2, O[2] + a[o + 10] * 1.2], 0xff0000); } }
  }
  const r2 = (v) => (typeof v === 'number' ? +v.toFixed(2) : v);
  return { E: d.E, N: d.N, egid: d.egid, type: d.type, flip: d.flip, nWalls: d.planes.length,
    nomain: nom.rafters.map((R) => ({ wall: R.wall, y: r2(R.y), ov: r2(R.ov), pitch: r2(R.pitch), plane: (({ nx, nz, u0, L, y0, y1 }) => ({ nx: r2(nx), nz: r2(nz), u0: r2(u0), L: r2(L), y0: r2(y0), y1: r2(y1) }))(d.planes[R.wall]) })),
    old: { rafters: old.rafters.map((R) => ({ wall: R.wall, y: r2(R.y), ov: r2(R.ov), pitch: r2(R.pitch) })), purlins: old.purlins.map((R) => ({ wall: R.wall, n: R.list.length, ov: r2(R.ov) })) },
    walls: neu.kd.map((w) => ({ ...w, y0: r2(w.y0), y1: r2(w.y1), n: w.n.map(r2), plane: (({ nx, nz, u0, L, cornerTop }) => ({ nx: r2(nx), nz: r2(nz), u0: r2(u0), L: r2(L), cornerTop: r2(cornerTop) }))(d.planes[w.id]) })) };
};
window.kitMark = (E, N, y, bE, bN, dist = 16, up = 9) => window.kitLook({ E, N, y, bE, bN }, dist, up);
window.kitLook = (i, dist = 16, up = 9) => {
  const w = typeof i === 'object' ? i : (window.__kitWorst || [])[i]; if (!w) return false;
  window.kitClear(); const x = w.E - E0, z = -(w.N - N0);
  dot([x, w.y, z], 0xff0000, 0.35);
  const dx = w.E - w.bE, dn = w.N - w.bN, l = Math.hypot(dx, dn) || 1;
  window.goView(w.E + dx / l * dist, w.N + dn / l * dist, w.y + up, w.E, w.N, w.y);
  return w;
};
// overlay for a building once it is loaded (quickshot cam js is not awaited): kitShow('E,N')
window.kitShow = (q) => {
  const [E, N] = String(q).split(',').map(Number);
  const t = setInterval(() => { if (!window.buildings?.kit?.spec || !F) return; const d = find(q); if (!d || Math.hypot(d.E - E, d.N - N) > 25 || !kitS().get(d.walls)) return; clearInterval(t); window.__kitShown = window.kitDebug(q, true); }, 250);
};
// probes at an LV95 point: inside at heights y0..y1 (scene y), roof hits; for checking the audit itself
window.kitProbe = (q, E, N, y0, y1, dy = 0.25) => {
  const d = find(q), G = geo(d), x = E - E0 - d.ox, z = -(N - N0) - d.oz, ins = [];
  for (let y = y0; y <= y1 + 1e-6; y += dy) ins.push([+y.toFixed(2), G.inside(x, y, z) ? 1 : 0, G.onWall(x, y, z, 0.3) ? 1 : 0]);
  return { b: [d.E, d.N], nb: nbrs(d).length, dupes: dumps().filter((o) => o.E === d.E && o.N === d.N).length, hits: G.hits(x, z).map((h) => +h.y.toFixed(2)), ins };
};
