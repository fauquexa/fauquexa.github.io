// More Swiss airfields: runways with markings, taxiways and aprons at their true place. Outlines: OpenStreetMap contributors (ODbL);
// heights along the runway: swisstopo. Meiringen has its own, richer module (runway.js) and shares its materials with these.
import * as THREE from 'three';
import { lv95ToLocal } from './geo.js?v=c1225f';
import { tarmacKit } from './runway.js?v=c1225f';
import { AirGrass } from './airgrass.js?v=c1225f';
import { AirProps } from './airprops.js?v=c1225f';
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), loc = (p) => { const q = lv95ToLocal(p[0], p[1], 0); return [q[0], q[2]]; }, RES = 2;
export class Airfields {
  constructor(scene, terrain) { this.scene = scene; this.terrain = terrain; this.grass = new AirGrass(this); this.props = new AirProps(this); this.list = []; this.ready = fetch(new URL('./data/airfields.json', import.meta.url)).then((r) => r.json()).then((j) => { this.list = j.map((f) => this.frame(f)); }).catch((e) => console.warn('airfields', e)); }
  frame(f) {
    const [ax, az] = loc(f.A), [bx, bz] = loc(f.B), L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, px = -dz, pz = dx, hw = f.w / 2;
    // height of the strip: the highest ground across it, gently smoothed along it
    const top = f.ys.map((_, i, a) => Math.max(...a.slice(Math.max(0, i - 1), i + 2))), ys = top.map((_, i, a) => { let s = 0, n = 0; for (let k = -3; k <= 3; k++) { const v = a[Math.min(a.length - 1, Math.max(0, i + k))]; s += v; n++; } return s / n; }), Y = (s) => { const q = Math.min(ys.length - 1.001, Math.max(0, (s + 60) / 30)), i = Math.floor(q); return ys[i] + (ys[i + 1] - ys[i]) * (q - i) + 0.2; };
    const ring = (p) => { const q = p.map(loc); if (Math.hypot(q[0][0] - q.at(-1)[0], q[0][1] - q.at(-1)[1]) < 0.3) q.pop(); return q; }, conc = (f.conc || []).map(ring), taxi = f.taxi.map(([w, p]) => ({ w: Math.min(30, w || 15), p: p.map(loc) })), apron = f.apron.map(ring);
    const all = [[ax, az], [bx, bz], ...taxi.flatMap((t) => t.p), ...apron.flat(), ...conc.flat()], x0 = Math.min(...all.map((p) => p[0])) - 40, x1 = Math.max(...all.map((p) => p[0])) + 40, z0 = Math.min(...all.map((p) => p[1])) - 40, z1 = Math.max(...all.map((p) => p[1])) + 40;
    return { localOf: loc, id: f.id, name: f.name, ref: f.ref, L, w: f.w, hw, Y, taxi, apron, conc, only: !!f.only, box: [x0, z0, x1, z1], mid: [(ax + bx) / 2, (az + bz) / 2], dir: V3(dx, 0, dz), at(s, w, h = 0) { return V3(ax + dx * s + px * w, this.Y(s) + h, az + dz * s + pz * w); }, sw: (x, z) => [(x - ax) * dx + (z - az) * dz, (x - ax) * px + (z - az) * pz], grp: null };
  }
  /** true on any tarmac: nothing grows there. A plan of every field with 2 m squares, drawn when it is first asked for */
  tarmac(x, z) {
    for (const f of this.list) { const [x0, z0, x1, z1] = f.box; if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (!f.plan) { const W = Math.ceil((x1 - x0) / RES), H = Math.ceil((z1 - z0) / RES), c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.scale(1 / RES, 1 / RES); g.translate(-x0, -z0); g.lineCap = g.lineJoin = 'round';
        for (const p of [...f.apron, ...f.conc]) { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); }
        for (const t of f.taxi) { g.lineWidth = t.w + 2; g.beginPath(); t.p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke(); }
        if (!f.only) { g.lineCap = 'butt'; g.lineWidth = f.w + 3; const a = f.at(-8, 0), b = f.at(f.L + 8, 0); g.beginPath(); g.moveTo(a.x, a.z); g.lineTo(b.x, b.z); g.stroke(); }
        const d = g.getImageData(0, 0, W, H).data; f.plan = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) f.plan[i] = d[i * 4 + 3] > 100 ? 1 : 0; f.pw = W; }
      if (f.plan[Math.floor((z - z0) / RES) * f.pw + Math.floor((x - x0) / RES)]) return true; }
    return false; }
  get(id) { return this.list.find((f) => f.id === id); }
  /** the built field whose tarmac is under x, z */
  height(x, z) { for (const f of this.list) { if (!f.grp) continue; const [s, w] = f.sw(x, z); if (!f.only && s > -8 && s < f.L + 8 && Math.abs(w) <= f.hw) return f.Y(s); if (this.tarmac(x, z)) { return this.lay(f, x, z, 0.16, true); } } return null; }
  /** height of taxiway and apron: on the ground, and level with the runway where they meet it */
  lay(f, x, z, up, live) { const g = live || !f.hs ? this.terrain.heightAt(x, z) : f.hs(x, z), [s, w] = f.sw(x, z), e = Math.abs(w) - f.hw, r = f.Y(Math.min(f.L, Math.max(0, s))); if (g == null) return r - 0.03; const k = s > -20 && s < f.L + 20 ? Math.min(1, Math.max(0, (e - 2) / 28)) : 1; return Math.max(g + up, (r - 0.03) * (1 - k) + (g + up) * k); }
  build(f) {
    if (f.grp) return f; const { F, mat } = tarmacKit(), grp = f.grp = new THREE.Group(); grp.name = 'airfield ' + f.id; this.scene.add(grp); f.soft = [];
    const put = (P, U, I, m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = m.userData.order ?? 0; grp.add(o); return o; };
    const quad = (s0, s1, w0, w1, h, m, h1 = h) => { const n = Math.max(1, Math.round((s1 - s0) / 30)), P = [], U = [], I = []; for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n; for (const [w, y] of [[w0, h], [w1, h1]]) { const p = f.at(s, w, y); P.push(p.x, p.y, p.z); U.push((s - s0) / 40, w === w0 ? 0 : 1); } if (i < n) { const b = i * 2; I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } } return put(P, U, I, m); };
    const { L, hw } = f; if (f.only) f.Y = (s) => window.__runway.at(s, 0, 0).y; else { quad(0, L, -hw, hw, 0, F.rwM);
    for (let s = 130; s < L - 130; s += 50) quad(s, s + 30, -0.45, 0.45, 0.03, F.rwW); for (const w of [-hw + 1, hw - 1.9]) quad(0, L, w, w + 0.9, 0.03, F.rwW);
    const bars = Math.round(hw * 0.3); for (const e of [6, L - 36]) for (let i = 0; i < bars; i++) for (const d of [-1, 1]) { const w = d * (2.2 + i * 2.7); quad(e, e + 30, Math.min(w, w + d * 1.8), Math.max(w, w + d * 1.8), 0.03, F.rwW); }
    for (const e of [300, L - 345]) for (const d of [-1, 1]) quad(e, e + 45, d < 0 ? -hw * 0.5 : hw * 0.5 - 4, d < 0 ? -hw * 0.5 + 4 : hw * 0.5, 0.03, F.rwW);
    // the numbers: 9 m high, read by the pilot coming in
    f.ref.split('/').forEach((t, i) => { const c = document.createElement('canvas'); c.width = 128; c.height = 160; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = '700 150px "Arial Narrow", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.translate(64, 86); g.scale(0.72, 1); g.fillText(t.slice(0, 2), 0, 0); const x = new THREE.CanvasTexture(c); x.anisotropy = 16; x.colorSpace = THREE.SRGBColorSpace;
      const m = mat({ map: x, color: 0xd9dad6, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, 3), P = [], U = [[0, 0], [1, 0], [0, 1], [1, 1]].flat(), k = i ? -1 : 1, s = i ? L - 42 : 42; for (const [a, b] of [[0, -4.5], [0, 4.5], [11, -4.5], [11, 4.5]]) { const p = f.at(s + k * a, k * b, 0.03); P.push(p.x, p.y, p.z); } put(P, U, [0, 1, 2, 1, 3, 2], m); });
    }
    // taxiways: ribbons of short pieces that follow the ground; aprons: their outline cut into 12 m squares
    const soft = (P, U, I, m, up) => { const o = put(P, U, I, m); f.soft.push([o, up]); }, inside = (x, z) => { const [s, w] = f.sw(x, z); return s > -4 && s < L + 4 && Math.abs(w) < hw - 0.5; };
    { const A = [[], [], []], B = [[], [], []]; const strip = (T, p, half) => { let run = 0, prev = null; for (let i = 0; i + 1 < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) continue; const n = Math.max(1, Math.ceil(l / 6));
        for (let k = i ? 1 : 0; k <= n; k++) { const q = k / n, x = x0 + (x1 - x0) * q, z = z0 + (z1 - z0) * q, joint = (k === n && p[i + 2]) || (k === 0 && i > 0), nx = joint ? p[i + 2][0] - x0 : x1 - x0, nz = joint ? p[i + 2][1] - z0 : z1 - z0, nl = Math.hypot(nx, nz) || 1, ox = -nz / nl * half, oz = nx / nl * half, b = T[0].length / 3; run += l / n;
          for (const c of [-1, 0, 1]) { T[0].push(x + ox * c, 0, z + oz * c); T[1].push(run / 40, (c + 1) / 2); }
          if (prev != null && !(inside(x, z) && inside(...prev.p))) for (const c of [0, 1]) T[2].push(prev.b + c, prev.b + c + 1, b + c, prev.b + c + 1, b + c + 1, b + c); prev = { b, p: [x, z] }; } } };
      for (const t of f.taxi) { strip(A, t.p, t.w / 2); strip(B, t.p, 0.15); } if (A[2].length) { soft(...A, F.txC, 0.16); soft(...B, F.txY, 0.19); } }
    for (const [polys, skin] of [[f.apron, F.txC], [f.conc, F.apC]]) { const P = [], U = [], I = [], C = 12; for (const poly of polys) { const X = poly.map((p) => p[0]), Z = poly.map((p) => p[1]); for (let i = Math.floor(Math.min(...X) / C); i * C < Math.max(...X); i++) for (let j = Math.floor(Math.min(...Z) / C); j * C < Math.max(...Z); j++) {
        let q = poly; for (const [a, v, d] of [[0, i * C, 1], [0, i * C + C, -1], [1, j * C, 1], [1, j * C + C, -1]]) { const o = []; for (let k = 0; k < q.length; k++) { const s = q[k], e = q[(k + 1) % q.length], sd = (s[a] - v) * d, ed = (e[a] - v) * d; if (sd >= 0) o.push(s); if ((sd >= 0) !== (ed >= 0)) { const t = sd / (sd - ed); o.push([s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t]); } } q = o; if (q.length < 3) break; }
        if (q.length < 3) continue; const v = q.map((p) => new THREE.Vector2(...p)), b = P.length / 3; for (const p of q) { P.push(p[0], 0, p[1]); U.push(p[0] / 40, p[1] / 40); } for (const t of THREE.ShapeUtils.triangulateShape(v, [])) I.push(b + t[0], b + t[1], b + t[2]); } } if (I.length) soft(P, U, I, skin, skin === F.apC ? 0.12 : 0.14); }
    this.grass.build(f); this.props.build(f); f.hs = null; f.laid = null; f.lod = 0; f.fresh = false; this.drape(f); return f; }
  /** lays taxiways and aprons on the ground; with n only the next n points, true when all are done */
  drape(f, n = Infinity) { const J = f.job || (f.job = { o: 0, i: 0 }); while (J.o < f.soft.length) { const [o, up] = f.soft[J.o], a = o.geometry.attributes.position; for (; J.i < a.count; J.i++) { if (n-- <= 0) return false; a.setY(J.i, this.lay(f, a.getX(J.i), a.getZ(J.i), up)); } a.needsUpdate = true; J.o++; J.i = 0; } f.job = null; f.fresh = true; return true; }
  /** every frame: ground tiles under an airfield are drawn first, the runway right after them (see airy in runway.js) */
  front(tiles) { const f = this.list.find((q) => q.job), t = performance.now(); if (f) this.drape(f, t - (this.t0 || 0) > 80 ? 3000 : 300); this.t0 = t; for (const m of tiles) { if (m.userData.strip === undefined && this.list.length) { const n = m.userData.node, h = n.size / 2; m.userData.strip = this.list.some(({ box: b }) => n.cx - h < b[2] + 110 && n.cx + h > b[0] - 110 && n.cz - h < b[3] + 110 && n.cz + h > b[1] - 110); if (m.userData.strip) m.renderOrder = -0.5; } } }
  /** once a second: build what comes near, lay the taxiways again whenever finer ground has arrived (a few points per frame), light of the day */
  update(cam) { for (const f of this.list) { const d = Math.hypot(cam.x - f.mid[0], cam.z - f.mid[1]); if (d > 26000) { if (f.grp) f.grp.visible = false; continue; } if (!f.grp && d < 9000 && (!f.only || window.__runway) && this.terrain.viewPending < 40 && this.terrain.heightAt(...f.mid) != null) this.build(f); if (!f.grp) continue; f.grp.visible = true; const b = f.box; f.hs = d < 9000 ? this.terrain.sampler(b[0] - 200, b[1] - 200, b[2] + 200, b[3] + 200) : null; const k = `${d < 1500 ? 4 : d < 3000 ? 3 : d < 6000 ? 2 : 1} ${d < 9000 ? this.terrain.stats.loaded : 0}`; if (k !== f.laid && !f.job) { f.laid = k; f.job = { o: 0, i: 0 }; }
    if (f.fresh && !f.job && (this.terrain.viewPending === 0 || performance.now() - (f.tl || 0) > 5000)) { f.fresh = false; f.tl = performance.now(); f.lod++; }   // grass, fence, signs and cars follow the ground too
    this.grass.settle(f, cam); this.props.settle(f, cam); } if (this.list.some((f) => f.grp?.visible)) tarmacKit().light(); }
}
