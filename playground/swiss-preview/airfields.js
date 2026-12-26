// More Swiss airfields: runways with markings, taxiways and aprons at their true place. Outlines: OpenStreetMap contributors (ODbL);
// heights along the runway: swisstopo. Meiringen has its own, richer module (runway.js) and shares its materials with these.
import * as THREE from 'three';
import { lv95ToLocal } from './geo.js?v=c1227e';
import { tarmacKit } from './runway.js?v=c1227e';
import { AirGrass, mapJob } from './airgrass.js?v=c1227e';
import { AirProps } from './airprops.js?v=c1227e';
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), loc = (p) => { const q = lv95ToLocal(p[0], p[1], 0); return [q[0], q[2]]; }, RES = 2;
export class Airfields {
  constructor(scene, terrain) { this.scene = scene; this.terrain = terrain; this.grass = new AirGrass(this); this.props = new AirProps(this); this.list = []; this.ready = fetch(new URL('./data/airfields.json?v=c1227e', import.meta.url)).then((r) => r.json()).then((j) => { const l = []; for (const f of j) { const q = this.frame(f), m = f.part && l.find((o) => o.id === f.id); if (m) { for (const o of [m, ...m.parts]) this.cross(q, o); m.parts.push(q); q.box.forEach((v, i) => { m.box[i] = i < 2 ? Math.min(m.box[i], v) : Math.max(m.box[i], v); }); } else l.push(q); } this.list = l; }).catch((e) => console.warn('airfields', e)); }
  /** a second runway (part) meets another one: over the crossing it takes that one's height */
  cross(q, m) {
    let s0 = null, best = m.hw; for (let s = 0; s <= q.L; s += 5) { const p = q.at(s, 0), [a, w] = m.sw(p.x, p.z); if (a > -40 && a < m.L + 40 && Math.abs(w) < best) { best = Math.abs(w); s0 = s; } } if (s0 == null) return;
    const Y0 = q.Y, x0 = q.at(0, 0), d = q.dir; q.Y = (s) => { const e = Math.abs(s - s0), k = e < 70 ? 1 : e > 260 ? 0 : 1 - (e - 70) / 190; if (!k) return Y0(s); const [a] = m.sw(x0.x + d.x * s, x0.z + d.z * s); return Y0(s) * (1 - k) + (m.Y(Math.min(m.L, Math.max(0, a))) - 0.05) * k; };
  }
  /** the road squares of the country contain the airfields' asphalt as well: what this module draws itself is taken out of them */
  trim(d, ox, oz) {
    if (!this.list.some(({ box: b }) => b[0] < ox + 1000 && b[2] > ox && b[1] < oz && b[3] > oz - 1000)) return;
    const n = d.pos.length / 3, on = new Int8Array(n), at = (x, z) => this.tarmac(x, z) && !this.list.some((f) => { if (!f.grass) return false; const [s, w] = f.sw(x, z); return s > -10 && s < f.L + 10 && Math.abs(w) < f.hw + 2; }), P = d.pos, I = d.idx, keep = [], lod = d.lod.map(() => 0);
    const hit = (i) => { if (!on[i]) { const x = P[i * 3] + ox, z = P[i * 3 + 2] + oz; on[i] = at(x, z) || at(x + 2, z) || at(x - 2, z) || at(x, z + 2) || at(x, z - 2) ? 1 : -1; } return on[i] > 0; };
    for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2];
      if (hit(a) && hit(b) && hit(c) && at((P[a * 3] + P[b * 3] + P[c * 3]) / 3 + ox, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3 + oz)) continue;
      keep.push(a, b, c); d.lod.forEach((l, k) => { if (t < l) lod[k] += 3; }); }
    d.idx = new I.constructor(keep); lod.forEach((l, k) => { d.lod[k] = l; });
  }
  /** is a runway, taxiway or apron nearer than r? */
  near(x, z, r) {
    for (const f of this.list) { const b = f.box; if (x < b[0] - r || x > b[2] + r || z < b[1] - r || z > b[3] + r) continue;
      f.segs ||= [...[f, ...f.parts].map((q) => { const a = q.at(0, 0), e = q.at(q.L, 0); return [a.x, a.z, e.x, e.z, q.hw]; }), ...f.taxi.flatMap((t) => t.p.slice(1).map((p, i) => [...t.p[i], ...p, t.w / 2])), ...[...f.apron, ...f.conc].flatMap((p) => p.map((q, i) => [...q, ...p[(i + 1) % p.length], 0]))];
      for (const [ax, az, bx, bz, h] of f.segs) { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r + h) return true; } if (this.tarmac(x, z)) return true; }
    return false; }
  frame(f) {
    const [ax, az] = loc(f.A), [bx, bz] = loc(f.B), L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, px = -dz, pz = dx, hw = f.w / 2;
    // height of the strip: the highest ground across it, gently smoothed along it
    const top = f.ys.map((_, i, a) => Math.max(...a.slice(Math.max(0, i - 1), i + 2))), ys = top.map((_, i, a) => { let s = 0, n = 0; for (let k = -3; k <= 3; k++) { const v = a[Math.min(a.length - 1, Math.max(0, i + k))]; s += v; n++; } return s / n; }); { const e = f.ys.map((v, i) => Math.max(0, v - ys[i] + 0.12)); if (!f.grass) for (let i = 0; i < ys.length; i++) { let m = 0; for (let k = -5; k <= 5; k++) m = Math.max(m, (e[i + k] || 0) * Math.cos(k * Math.PI / 12) ** 2); ys[i] += m; } }   /* a hump the smoothing has cut off would come through the asphalt: the runway goes over it */ const Y = (s) => { const q = Math.min(ys.length - 1.001, Math.max(0, (s + 60) / 30)), i = Math.floor(q); return ys[i] + (ys[i + 1] - ys[i]) * (q - i) + 0.2; };
    const ring = (p) => { const q = p.map(loc); if (Math.hypot(q[0][0] - q.at(-1)[0], q[0][1] - q.at(-1)[1]) < 0.3) q.pop(); return q; }, conc = (f.conc || []).map(ring), st = (f.st || []).map(([e, n, h, c]) => [...loc([e, n]), h, c]), taxi = f.taxi.map(([w, p]) => ({ w: Math.min(30, w || 15), p: p.map(loc) })), apron = f.apron.map(ring);
    const all = [[ax, az], [bx, bz], ...taxi.flatMap((t) => t.p), ...apron.flat(), ...conc.flat()], x0 = Math.min(...all.map((p) => p[0])) - 40, x1 = Math.max(...all.map((p) => p[0])) + 40, z0 = Math.min(...all.map((p) => p[1])) - 40, z1 = Math.max(...all.map((p) => p[1])) + 40;
    return { localOf: loc, id: f.id, name: f.name, ref: f.ref, L, w: f.w, hw, Y, taxi, st, apron, conc, only: !!f.only, grass: !!f.grass, parts: [], A: f.A, B: f.B, box: [x0, z0, x1, z1], mid: [(ax + bx) / 2, (az + bz) / 2], dir: V3(dx, 0, dz), at(s, w, h = 0) { return V3(ax + dx * s + px * w, this.Y(s) + h, az + dz * s + pz * w); }, sw: (x, z) => [(x - ax) * dx + (z - az) * dz, (x - ax) * px + (z - az) * pz], grp: null };
  }
  /** true on any tarmac: nothing grows there. A plan of every field with 2 m squares, drawn when it is first asked for */
  tarmac(x, z) {
    for (const f of this.list) { const [x0, z0, x1, z1] = f.box; if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (!f.plan) { const W = Math.ceil((x1 - x0) / RES), H = Math.ceil((z1 - z0) / RES), c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.scale(1 / RES, 1 / RES); g.translate(-x0, -z0); g.lineCap = g.lineJoin = 'round';
        for (const p of [...f.apron, ...f.conc]) { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); }
        for (const t of f.taxi) { g.lineWidth = t.w + 2; g.beginPath(); t.p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke(); }
        for (const q of [f, ...f.parts]) { g.lineCap = 'butt'; g.lineWidth = q.w + 3; const a = q.at(-8, 0), b = q.at(q.L + 8, 0); g.beginPath(); g.moveTo(a.x, a.z); g.lineTo(b.x, b.z); g.stroke(); }
        const d = new Uint32Array(g.getImageData(0, 0, W, H).data.buffer), q = new Uint8Array(W * H); for (let i = 0; i < d.length; i++) if (d[i] >>> 24 > 100) q[i] = 1; f.plan = q; f.pw = W; }
      if (f.plan[Math.floor((z - z0) / RES) * f.pw + Math.floor((x - x0) / RES)]) return true; }
    return false; }
  get(id) { return this.list.find((f) => f.id === id); }
  /** the built field whose tarmac is under x, z */
  height(x, z) { for (const f of this.list) { if (!f.grp) continue; if (!f.only) for (const q of [f, ...f.parts]) { const [s, w] = q.sw(x, z); if (s > -8 && s < q.L + 8 && Math.abs(w) <= q.hw) return f.grass ? null : q.Y(s); } if (this.tarmac(x, z)) { return this.lay(f, x, z, 0.16, true); } } return null; }
  /** height of taxiway and apron: on the ground, and level with the runway where they meet it */
  lay(f, x, z, up, live) { const g = live || !f.hs ? this.terrain.heightAt(x, z) : f.hs(x, z), q = f.parts.length ? this.nearest(f, x, z) : f, [s, w] = q.sw(x, z), e = Math.abs(w) - q.hw, r = q.Y(Math.min(q.L, Math.max(0, s))); if (g == null) return r - 0.03; if (f.grass) return g + up; const k = s > -20 && s < q.L + 20 ? Math.min(1, Math.max(0, (e - 2) / 28)) : 1; return Math.max(g + up, (r - 0.03) * (1 - k) + (g + up) * k); }
  nearest(f, x, z) { let b = f, d = Infinity; for (const q of [f, ...f.parts]) { const [s, w] = q.sw(x, z), e = Math.hypot(Math.max(0, -s, s - q.L), Math.max(0, Math.abs(w) - q.hw)); if (e < d) { d = e; b = q; } } return b; }
  build(f) {
    if (f.grp) return f; const { F, mat } = tarmacKit(), grp = f.grp = new THREE.Group(); grp.name = 'airfield ' + f.id; this.scene.add(grp); f.soft = [];
    const put = (P, U, I, m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = m.userData.order ?? 0; grp.add(o); return o; };
    const quadOf = (f, s0, s1, w0, w1, h, m, h1 = h) => { const n = Math.max(1, Math.round((s1 - s0) / 30)), P = [], U = [], I = []; for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n; for (const [w, y] of [[w0, h], [w1, h1]]) { const p = f.at(s, w, y); P.push(p.x, p.y, p.z); U.push((s - s0) / 40, w === w0 ? 0 : 1); } if (i < n) { const b = i * 2; I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } } return put(P, U, I, m); };
    if (f.only) f.Y = (s) => window.__runway.at(s, 0, 0).y; const main = f; if (!f.only && !f.grass) for (const f of [main, ...main.parts]) { const { L, hw } = f, quad = (...a) => quadOf(f, ...a); quad(0, L, -hw, hw, 0, F.rwM);
    for (let s = 130; s < L - 130; s += 50) quad(s, s + 30, -0.45, 0.45, 0.03, F.rwW); for (const w of [-hw + 1, hw - 1.9]) quad(0, L, w, w + 0.9, 0.03, F.rwW);
    const bars = Math.min(Math.round(hw * 0.3), Math.floor((hw - 4.5) / 2.7) + 1); for (const e of [6, L - 36]) for (let i = 0; i < bars; i++) for (const d of [-1, 1]) { const w = d * (2.2 + i * 2.7); quad(e, e + 30, Math.min(w, w + d * 1.8), Math.max(w, w + d * 1.8), 0.03, F.rwW); }
    if (L > 1000) for (const e of [300, L - 345]) for (const d of [-1, 1]) quad(e, e + 45, d < 0 ? -hw * 0.5 : hw * 0.5 - 4, d < 0 ? -hw * 0.5 + 4 : hw * 0.5, 0.03, F.rwW);
    // the numbers: 9 m high, read by the pilot coming in
    f.ref.split('/').forEach((t, i) => { const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = '700 150px "Arial Narrow", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.translate(64, 86); g.scale(0.72, 1); g.fillText(t.slice(0, 2), 0, 0); const x = new THREE.CanvasTexture(c); x.anisotropy = 16; x.colorSpace = THREE.SRGBColorSpace;
      const m = mat({ map: x, color: 0xd9dad6, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, 3), P = [], U = [[0, 0], [1, 0], [0, 1], [1, 1]].flat(), k = i ? -1 : 1, s = i ? L - 42 : 42; for (const [a, b] of [[0, -4.5], [0, 4.5], [11, -4.5], [11, 4.5]]) { const p = f.at(s + k * a, k * b, 0.03); P.push(p.x, p.y, p.z); } put(P, U, [0, 1, 2, 1, 3, 2], m); });
    }
    // taxiways: ribbons of short pieces that follow the ground; aprons: their outline cut into 12 m squares
    const soft = (P, U, I, m, up, slab = 0) => { const o = put(P, U, I, m); f.soft.push([o, up, slab]); }, inside = (x, z) => { return !f.grass && [f, ...f.parts].some((q) => { const [s, w] = q.sw(x, z); return s > -4 && s < q.L + 4 && Math.abs(w) < q.hw - 0.5; }); };
    { const A = [[], [], []], B = [[], [], []]; const strip = (T, p, half) => { let run = 0, prev = null; for (let i = 0; i + 1 < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) continue; const n = Math.max(1, Math.ceil(l / 6));
        for (let k = i ? 1 : 0; k <= n; k++) { const q = k / n, x = x0 + (x1 - x0) * q, z = z0 + (z1 - z0) * q, joint = (k === n && p[i + 2]) || (k === 0 && i > 0), nx = joint ? p[i + 2][0] - x0 : x1 - x0, nz = joint ? p[i + 2][1] - z0 : z1 - z0, nl = Math.hypot(nx, nz) || 1, ox = -nz / nl * half, oz = nx / nl * half, b = T[0].length / 3; run += l / n;
          for (const c of [-1, 0, 1]) { T[0].push(x + ox * c, 0, z + oz * c); T[1].push(run / 40, (c + 1) / 2); }
          if (prev != null && !(inside(x, z) && inside(...prev.p))) for (const c of [0, 1]) T[2].push(prev.b + c, prev.b + c + 1, b + c, prev.b + c + 1, b + c + 1, b + c); prev = { b, p: [x, z] }; } } };
      for (const t of f.taxi) { strip(A, t.p, t.w / 2); strip(B, t.p, 0.15); } if (A[2].length) { soft(...A, F.txC, 0.16); soft(...B, F.txY, 0.19); } }
    for (const [polys, skin] of [[f.apron, f.L > 2400 ? F.apC : F.apA], [f.conc, F.apC]]) { const P = [], U = [], I = [], C = f.L > 2400 ? 7 : 12; for (const poly of polys) { const X = poly.map((p) => p[0]), Z = poly.map((p) => p[1]); for (let i = Math.floor(Math.min(...X) / C); i * C < Math.max(...X); i++) for (let j = Math.floor(Math.min(...Z) / C); j * C < Math.max(...Z); j++) {
        let q = poly; for (const [a, v, d] of [[0, i * C, 1], [0, i * C + C, -1], [1, j * C, 1], [1, j * C + C, -1]]) { const o = []; for (let k = 0; k < q.length; k++) { const s = q[k], e = q[(k + 1) % q.length], sd = (s[a] - v) * d, ed = (e[a] - v) * d; if (sd >= 0) o.push(s); if ((sd >= 0) !== (ed >= 0)) { const t = sd / (sd - ed); o.push([s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t]); } } q = o; if (q.length < 3) break; }
        if (q.length < 3) continue; const v = q.map((p) => new THREE.Vector2(...p)), b = P.length / 3; for (const p of q) { P.push(p[0], 0, p[1]); U.push(p[0] / 40, p[1] / 40); } for (const t of THREE.ShapeUtils.triangulateShape(v, [])) I.push(b + t[0], b + t[1], b + t[2]); } } if (I.length) soft(P, U, I, skin, skin === F.apC && f.L < 2400 ? 0.12 : 0.15, C / 2); }
    this.grass.build(f); this.props.build(f); f.hs = null; f.laid = null; f.lod = 0; f.fresh = false; this.drape(f); return f; }
  /** lays taxiways and aprons on the ground; with n only the next n points, true when all are done */
  drape(f, n = Infinity) { const J = f.job || (f.job = { o: 0, i: 0 }); while (J.o < f.soft.length) { const [o, up, slab] = f.soft[J.o], a = o.geometry.attributes.position; for (; J.i < a.count; J.i++) { if (n <= 0) return false; const x = a.getX(J.i), z = a.getZ(J.i); if (J.dirty && !J.dirty.some((q) => x > q[0] && x < q[2] && z > q[1] && z < q[3])) { n -= 0.1; continue; } n--; let y = this.lay(f, x, z, up); if (slab && !f.grass) { const h = (u, v) => (f.hs ? f.hs(x + u, z + v) : this.terrain.heightAt(x + u, z + v)) ?? y - up, a1 = h(slab, 0), a2 = h(-slab, 0), b1 = h(0, slab), b2 = h(0, -slab), g = y - up; if (Math.max(Math.max(a1, a2) - g - Math.abs(a1 - a2) / 2, Math.max(b1, b2) - g - Math.abs(b1 - b2) / 2) > 0.04) y = Math.max(y, a1 + up, a2 + up, b1 + up, b2 + up); } a.setY(J.i, y); }   /* a bump inside a slab (not a slope) must not come through */ a.needsUpdate = true; J.o++; J.i = 0; } f.job = null; f.fresh = true; return true; }
  /** far behind: the field gives its memory back and is built again on the next visit */
  drop(f) { f.grp.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.geometry) { o.geometry.dispose(); if (o.name === 'airfield sheet') o.material.dispose(); } }); this.scene.remove(f.grp); f.map?.tex.dispose(); for (const k of ['grp', 'map', 'plan', 'job', 'hs', 'laid', 'props', 'stand', 'edge', 'wires', 'halos', 'signMesh', 'rideM', 'rides', 'prep', 'parkJob', 'edgeJob', 'segs']) f[k] = null; f.soft = []; f.parked = false; }
  /** the long jobs of a field (its map, its vehicles and fence) in slices of a few milliseconds */
  work(t0) {
    const f = this.list.find((q) => q.prep || q.parkJob || q.edgeJob); this.props.drive(t0 / 1000); if (!f) return; const ms = this.hurry ? 45 : this.terrain.viewPending > 0 ? 9 : 4;
    try { while (performance.now() - t0 < ms) { if (f.prep) { if (f.prep.next().done) { f.prep = null; if (!f.grp) this.build(f); return; } } else if (f.edgeJob) { const r = f.edgeJob.next(); if (r.done) { f.edge = r.value; f.edgeJob = null; return; } } else if (f.parkJob.next().done) { f.parkJob = null; return; } } } catch (e) { console.warn('airfield', f.id, e); f.prep = f.parkJob = f.edgeJob = null; }
  }
  /** every frame: ground tiles under an airfield are drawn first, the runway right after them (see airy in runway.js) */
  front(tiles) { const f = this.list.find((q) => q.job), t = performance.now(); if (f) { const ms = t - (this.t0 || 0) > 80 || this.hurry ? 16 : 4; while (!this.drape(f, 1000) && performance.now() - t < ms); } this.t0 = t;   /* a time, not a number of points: Zürich has 216,000 and showed green ground through its aprons for seconds */
    this.work(t); for (const m of tiles) { if (m.userData.strip === undefined && this.list.length) { const n = m.userData.node, h = n.size / 2; m.userData.strip = this.list.some(({ box: b }) => n.cx - h < b[2] + 110 && n.cx + h > b[0] - 110 && n.cz - h < b[3] + 110 && n.cz + h > b[1] - 110); if (m.userData.strip) m.renderOrder = -0.5; } } }
  /** once a second: build what comes near, lay the taxiways again whenever finer ground has arrived (a few points per frame), light of the day */
  update(cam) { this.cam = cam; for (const f of this.list) { const d = Math.hypot(cam.x - f.mid[0], cam.z - f.mid[1]); if (d > 26000) { if (f.grp) { f.grp.visible = false; if (d > 45000 && !f.only) this.drop(f); } continue; } if (!f.grp && d < 9000 && (!f.only || window.__runway) && (this.terrain.viewPending < 40 || this.hurry === f.id) && this.terrain.heightAt(...f.mid) != null && !f.prep) { if (f.map) this.build(f); else f.prep = mapJob(f); } if (!f.grp) continue; f.grp.visible = true; const b = f.box; f.hs = d < 9000 ? this.terrain.sampler(b[0] - 200, b[1] - 200, b[2] + 200, b[3] + 200) : null; if (!f.job && (d < 9000 || !f.laid)) {   /* which ground tiles lie under the field now? Only what stands on changed ones is laid again (a count of loaded tiles missed the way back to tiles that were there already) */
        const now = new Map(); for (const m of this.terrain.drawn.concat(this.terrain.hmCover || [])) { const n = m.userData.node, q = n.box; if (q.max.x >= b[0] && q.min.x <= b[2] && q.max.z >= b[1] && q.min.z <= b[3]) now.set(n.key, [q.min.x - 8, q.min.z - 8, q.max.x + 8, q.max.z + 8]); }
        const was = f.laid, dirty = []; for (const [k, q] of now) if (!was?.has(k)) dirty.push(q); if (was) for (const [k, q] of was) if (!now.has(k)) dirty.push(q);
        if (dirty.length || !was) { f.laid = now; f.job = { o: 0, i: 0, dirty: was && dirty.length < 60 ? dirty : null }; } }
    if (f.fresh && !f.job && (this.terrain.viewPending === 0 || performance.now() - (f.tl || 0) > 5000)) { f.fresh = false; f.tl = performance.now(); f.lod++; }   // grass, fence, signs and cars follow the ground too
    this.grass.settle(f, cam); this.props.settle(f, cam); } if (this.list.some((f) => f.grp?.visible)) tarmacKit().light(); }
}
