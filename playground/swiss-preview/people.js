// People: simple block figures who walk along the mapped footpaths, pavements and squares near the camera (data/roads/g, made from
// OpenStreetMap). Where someone is follows from the clock alone, as with the trains, so there is nothing to simulate; the graphics card swings arms
// and legs. Clothes, skin and hair come from a number per person.
import * as THREE from 'three';
import { U as SU, CURV_VERT, ATMOS, SHADOW, RELIEF } from './shaders.js?v=c1227j';
import { E0, N0 } from './geo.js?v=c1227j';
import { MAP, HAS, covered } from './datahost.js?v=c1227j';
const REACH = 280, MAX = 220, STEP = 3, C = (h) => new THREE.Color(h), hash = (n) => { const q = Math.sin(n * 127.1) * 43758.5453; return q - Math.floor(q); };
const WALK = new Set(['footway', 'pedestrian', 'path', 'steps', 'platform', 'track', 'cycleway']);

// ---------- figures: x to the left, y up, z ahead; a colour is fixed or one of the person's own: top, legs, skin, hair, extra
const TOP = 1, LEG = 2, SKIN = 3, HAIR = 4, BAG = 5, SHADE = 6, BLACK = C(0x17171a), SHOE = C(0x2a211b), GREY = C(0x6e7378);
class Fig {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.l = []; }
  // box around x, y, z; limb: [height of the joint, swing -1 .. 1]
  box(x, y, z, a, b, d, col, limb = [0, 0]) {
    const X = [x - a / 2, x + a / 2], Y = [y - b / 2, y + b / 2], Z = [z - d / 2, z + d / 2], slot = typeof col === 'number' ? col : 0, q = slot ? [1, 1, 1] : col.toArray();
    for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      if (ax === 1 && s < 0 && Y[0] < .06) continue; const n = [0, 0, 0]; n[ax] = s; const u = (ax + 1) % 3, v = (ax + 2) % 3, B = [X, Y, Z], pt = (i, j) => { const o = []; o[ax] = B[ax][s > 0 ? 1 : 0]; o[u] = B[u][i]; o[v] = B[v][j]; return o; };
      const f = [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)]; for (const i of s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { this.p.push(...f[i]); this.n.push(...n); this.c.push(...q); this.k.push(slot); this.l.push(limb[0], limb[1]); }
    }
  }
  geo() {
    const s = .42; for (const [x, z] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]]) { this.p.push(x * s, .03, z * s); this.n.push(0, 1, 0); this.c.push(x, z, 0); this.k.push(SHADE); this.l.push(0, 0); }   // soft shadow at the feet
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aSlot', f(this.k, 1)); g.setAttribute('aLimb', f(this.l, 2)); return g;
  }
}
function figure(o) {
  const F = new Fig(), H = .84, S = 1.4;
  for (const e of [-1, 1]) {
    const L = [H, e], A = [S - .03, -e * (o.still && e > 0 ? .25 : .8)]; F.box(e * .1, .45, 0, .165, .74, .185, o.skirt ? SKIN : LEG, L); F.box(e * .1, .05, .04, .17, .1, .28, o.shoe || SHOE, L);
    F.box(e * .285, 1.13, 0, .125, .54, .155, o.vest ? GREY : TOP, A); F.box(e * .285, .8, .01, .115, .12, .13, SKIN, A);
    if (o.poles) F.box(e * .33, .47, .16, .022, .94, .022, BLACK, A);
  }
  if (o.stick) F.box(.31, .43, .1, .03, .86, .03, C(0x5a3a20), [S, .3]);
  F.box(0, 1.1, 0, .43, .6, .245, TOP); if (o.coat) F.box(0, .72, 0, .42, .3, .25, TOP); if (o.skirt) F.box(0, .7, 0, .43, .36, .29, LEG); if (o.scarf) F.box(0, 1.4, .02, .3, .09, .26, BAG);
  F.box(0, 1.44, 0, .13, .1, .13, SKIN); F.box(0, 1.6, 0, .25, .26, .25, SKIN); for (const e of [-1, 1]) F.box(e * .058, 1.615, .126, .03, .035, .006, BLACK);
  if (o.cap) { F.box(0, 1.745, 0, .275, .09, .275, BAG); F.box(0, 1.715, .18, .24, .025, .11, BAG); F.box(0, 1.63, -.115, .268, .16, .05, HAIR); }
  else if (!o.bald) { F.box(0, 1.755, -.012, .28, .085, .29, HAIR); F.box(0, o.long ? 1.53 : 1.63, -.13, .28, o.long ? .38 : .2, .05, HAIR); if (o.long) for (const e of [-1, 1]) F.box(e * .135, 1.59, -.05, .025, .28, .16, HAIR); }
  if (o.pack) { F.box(0, 1.15, -.215, .33, .46, .19, BAG); for (const e of [-1, 1]) F.box(e * .13, 1.2, .126, .05, .4, .012, BAG); }
  if (o.bag) F.box(.38, .72, .02, .09, .24, .32, BAG, [S - .03, -.8]); if (o.sash) { F.box(0, 1.16, .13, .44, .07, .012, C(0xff7a1a)); F.box(.12, 1.25, .131, .07, .32, .012, C(0xff7a1a)); F.box(-.12, 1.25, .131, .07, .32, .012, C(0xff7a1a)); }
  if (o.vest) { F.box(0, 1.1, 0, .445, .56, .262, C(0xf0761c)); F.box(0, 1.0, 0, .45, .05, .268, C(0xe4e6e0)); }
  if (o.case) { F.box(.36, .36, -.42, .24, .56, .38, BAG); F.box(.36, .78, -.3, .05, .3, .03, GREY); }
  if (o.pram) { F.box(0, .74, .78, .42, .3, .72, BAG); F.box(0, .98, .56, .42, .26, .28, BAG); F.box(0, .98, .3, .4, .03, .24, BLACK); for (const e of [-1, 1]) for (const z of [.5, 1.05]) F.box(e * .22, .14, z, .04, .28, .28, BLACK); F.box(0, .42, .78, .3, .36, .06, GREY); }
  if (o.dog) { const x = -.62; F.box(x, .42, .5, .17, .2, .52, HAIR); F.box(x, .6, .8, .16, .18, .24, HAIR); F.box(x, .56, .96, .08, .08, .12, BLACK); F.box(x, .56, .2, .05, .2, .05, HAIR); for (const e of [-1, 1]) for (const z of [.3, .7]) F.box(x + e * .055, .17, z, .055, .34, .06, HAIR, [.34, e * (z > .5 ? 1 : -1)]); }
  return F.geo();
}
// figure, weight in town, weight on paths in the country, height
const KINDS = [[{}, 20, 8, 1.0], [{ long: 1 }, 17, 7, .94], [{ long: 1, skirt: 1, bag: 1 }, 10, 1, .93], [{ coat: 1, bag: 1 }, 10, 1, 1.0], [{ long: 1, coat: 1, scarf: 1 }, 9, 2, .95], [{ cap: 1, pack: 1, poles: 1 }, 2, 26, 1.0], [{ long: 1, pack: 1 }, 7, 14, .95], [{ pack: 1, sash: 1 }, 5, 2, .69], [{ long: 1, pack: 1, cap: 1 }, 4, 3, .72],
  [{ coat: 1, stick: 1, bald: 1 }, 5, 3, .95], [{ case: 1 }, 5, 0, 1.0], [{ long: 1, pram: 1 }, 4, 1, .95], [{ cap: 1, dog: 1 }, 5, 8, 1.0], [{ vest: 1, cap: 1 }, 2, 1, 1.02]];
const pick = (u, j) => { let s = 0; for (const k of KINDS) s += k[j]; u *= s; for (let i = 0; i < KINDS.length; i++) if ((u -= KINDS[i][j]) < 0) return i; return 0; };
const list = (a) => a.map((h) => { const c = C(h); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; }), pal = (n, a) => `vec3 ${n}(float u) { ${list(a).map((v, i, l) => (i < l.length - 1 ? `if (u < ${((i + 1) / l.length).toFixed(4)}) return ${v};` : `return ${v};`)).join(' ')} }`;
function material() {
  return new THREE.ShaderMaterial({ uniforms: { ...SU }, vertexShader: /* glsl */`
${CURV_VERT}
attribute float aSlot; attribute vec2 aLimb; attribute vec3 iWho; attribute vec3 color;   // iWho: number of the person, step, how far the legs swing
varying vec3 vCol, vW, vN; varying float vS;
float h1(float n) { return fract(sin(n * 91.7) * 4371.3); }
${pal('top', [0x1f2f4a, 0xb3241c, 0x3f5a3c, 0xd8d5cc, 0x26272b, 0x7d8b98, 0xd2a62c, 0x7a2d48, 0x2f7f8c, 0x8a5a36, 0xe07b2e, 0x4a6fa8])}
${pal('leg', [0x2c3f60, 0x23242a, 0x6b6147, 0x4b4f57, 0x34496b, 0x8d8468])}
${pal('skin', [0xe6bd9c, 0xe0b08c, 0xd9a37c, 0xe9c4a6, 0xb97f56, 0x7a4b30, 0xc99468])}
${pal('hair', [0x2a1a12, 0x5a3820, 0x8a5e34, 0xc99a4c, 0x141210, 0x9a9691, 0xd8d6d0, 0x6d3a20])}
${pal('extra', [0x2c6b4c, 0x6a3d22, 0x23262d, 0xc7352b, 0x2d5fa0, 0xe8e2d0, 0xe5c21e])}
void main() {
  vec3 p = position, n = normal; float a = aLimb.y * sin(iWho.y) * iWho.z, s = sin(a), c = cos(a);
  p.y -= aLimb.x; p.yz = mat2(c, s, -s, c) * p.yz; p.y += aLimb.x; n.yz = mat2(c, s, -s, c) * n.yz;
  if (aSlot < 5.5) p.y += 0.03 * iWho.z * abs(cos(iWho.y));
  vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(instanceMatrix) * n); vS = aSlot; float q = iWho.x;
  vCol = aSlot < 0.5 ? color : aSlot < 1.5 ? top(h1(q)) : aSlot < 2.5 ? leg(h1(q + 1.7)) : aSlot < 3.5 ? skin(h1(q + 3.1)) : aSlot < 4.5 ? hair(h1(q + 5.3)) : aSlot < 5.5 ? extra(h1(q + 7.9)) : color;
  gl_Position = projectionMatrix * eyeOf(curved(w));
}`, fragmentShader: /* glsl */`
uniform vec3 uCamPos; varying vec3 vCol, vW, vN; varying float vS;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  if (vS > 5.5) { float d = 1.0 - dot(vCol.xy, vCol.xy), k = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (d * 0.75 < k) discard; gl_FragColor = vec4(aerial(vec3(0.02) * reliefLight(vec3(0.0, 1.0, 0.0), 0.3, 1.0), vW, uCamPos), 1.0); }
  else { vec3 n = normalize(vN); gl_FragColor = vec4(aerial(vCol * reliefLight(n, terrainShadow(vW, vec3(0.0, 1.0, 0.0)), 0.8 + 0.2 * n.y) * PHOTO_GAIN, vW, uCamPos), 1.0); }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
}

// ---------- the paths of one square: read and joined to long lines beside the page's own work
const WORK = `onmessage = async (e) => { const { k, url, alt, walk } = e.data; try { let r = await fetch(url).catch(() => null); if (!r?.ok) r = await fetch(alt); if (!r.ok) throw 0; const g = await r.json(), W = new Set(walk), A = new Map(), E = [];
  for (const q of g.edges) { if (!W.has(q.cls) || q.flags & 2 || q.len < .5 || q.geom.length < 2) continue; const i = E.push({ a: q.a, b: q.b, g: q.geom, br: q.flags & 1, c: q.cls === 'path' || q.cls === 'track' ? 1 : 0, u: 0 }) - 1; for (const n of [q.a, q.b]) { if (!A.has(n)) A.set(n, []); A.get(n).push(i); } }
  let all = 0; const L = []; const way = (P, end) => { const n = P.length, [p, q] = end ? [P[Math.max(0, n - 2)], P[n - 1]] : [P[Math.min(1, n - 1)], P[0]], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
  for (let i = 0; i < E.length; i++) { if (E[i].u) continue; E[i].u = 1; let P = E[i].g.map((p) => [...p, E[i].br]), ends = [E[i].a, E[i].b];
    for (const end of [1, 0]) for (let s = 0; s < 60; s++) { const node = ends[end], d = way(P, end); let b = null; for (const j of A.get(node)) { const q = E[j]; if (q.u) continue; const f = q.a === node, G = f ? q.g : [...q.g].reverse(), l = Math.hypot(G[1][0] - G[0][0], G[1][1] - G[0][1]) || 1, c = ((G[1][0] - G[0][0]) * d[0] + (G[1][1] - G[0][1]) * d[1]) / l; if (c > .2 && (!b || c > b.c)) b = { c, G, q, n: f ? q.b : q.a }; }
      if (!b) break; b.q.u = 1; const G = b.G.map((p) => [...p, b.q.br]).slice(1); P = end ? P.concat(G) : G.reverse().concat(P); ends[end] = b.n; }
    let len = 0; for (let j = 1; j < P.length; j++) len += Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]); if (len < 14) continue; all += len; L.push({ P: new Float32Array(P.flat()), len, wild: E[i].c }); }
  postMessage({ k, o: g.origin, L, all }, L.map((l) => l.P.buffer)); } catch (x) { postMessage({ k, L: [], all: 0 }); } }`;

export class People {
  constructor(scene, roads) {
    this.roads = roads; this.group = new THREE.Group(); this.group.name = 'people'; scene.add(this.group); this.tiles = new Map(); this.near = []; this.t = 0; this.q = []; this.stats = { people: 0, ms: 0 }; this.mat = material(); this.M = KINDS.map(() => null);
    this.worker = new Worker(URL.createObjectURL(new Blob([WORK], { type: 'text/javascript' }))); this.worker.onmessage = (e) => this._got(e.data);
  }
  setVisible(v) { this.group.visible = v; }
  _got({ k, o, L, all }) {
    const T = this.tiles.get(k); if (!T) return; const base = all > 25000 ? 38 : all > 9000 ? 60 : 110,   // the paths that are kept (life.js and the cinema use them too)
      dens = all > 40000 ? 90 : all > 25000 ? 150 : all > 9000 ? 320 : 600;   // metres of path for each walker
    T.lines = L.map((l, i) => {
      const n = l.P.length / 4, m = Math.max(2, Math.ceil(l.len / STEP) + 1), X = new Float32Array(m), Z = new Float32Array(m), Y = new Float32Array(m), B = new Uint8Array(m); let s = 0, j = 0, d = 0; const at = (q, f) => l.P[q * 4 + f];
      for (let a = 0; a < m; a++) { const w = l.len * a / (m - 1); while (j < n - 2 && s + (d = Math.hypot(at(j + 1, 0) - at(j, 0), at(j + 1, 1) - at(j, 1))) < w) { s += d; j++; } d = Math.hypot(at(j + 1, 0) - at(j, 0), at(j + 1, 1) - at(j, 1)) || 1; const t = Math.min(1, Math.max(0, (w - s) / d)); X[a] = o[0] + at(j, 0) + (at(j + 1, 0) - at(j, 0)) * t - E0; Z[a] = N0 - (o[1] + at(j, 1) + (at(j + 1, 1) - at(j, 1)) * t); Y[a] = at(j, 2) + (at(j + 1, 2) - at(j, 2)) * t; B[a] = Math.max(at(j, 3), at(j + 1, 3)); }
      const id = hash(o[0] * .013 + o[1] * .0071 + i * 1.37) * 9999, keep = Math.floor(l.len / (l.wild ? 160 : base) + hash(id)), N = Math.floor(l.len / (l.wild ? 900 : dens) + hash(id)); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let a = 0; a < m; a++) { x0 = Math.min(x0, X[a]); x1 = Math.max(x1, X[a]); z0 = Math.min(z0, Z[a]); z1 = Math.max(z1, Z[a]); }
      return { X, Y, Z, B, G: null, t: 0, m, L: l.len, N, keep, id, wild: l.wild || all < 6000 ? 2 : 1, box: [x0, z0, x1, z1] };
    }).filter((l) => l.keep);
  }
  _ground(l, t0) {   // in slices: a joined path can be kilometres long
    const R = this.roads(), J = l.job ||= { a: 0, ok: true, G: new Float32Array(l.m) }, G = J.G; let ok = J.ok; for (; J.a < l.m; J.a++) { const a = J.a; if ((a & 15) === 15 && performance.now() - t0 > (window.life?.hurry ? 5 : .4)) { J.ok = ok; J.a++; this._one(R, l, G, a) || (J.ok = false); return false; } if (!this._one(R, l, G, a)) ok = false; } l.G = ok ? G : l.G; l.t = performance.now(); l.job = null; return true; }
  _one(R, l, G, a) {
    if (l.B[a]) { const p = Math.max(0, a - 1), q = Math.min(l.m - 1, a + 1), ux = l.X[q] - l.X[p], uz = l.Z[q] - l.Z[p], n = Math.hypot(ux, uz) || 1; const h = R.drawnAt(l.X[a], l.Z[a], ux / n, uz / n, l.Y[a], 2); G[a] = h != null && Math.abs(h - l.Y[a]) < 0.35 ? h : l.Y[a]; return true; }   // on a bridge: the deck as drawn
    const g = R.groundHeight(l.X[a], l.Z[a]); G[a] = g != null && Math.abs(g - l.Y[a]) < 6 ? g : l.Y[a]; return g != null;
  }
  update(camera) {
    const R = this.roads(); if (!R?.groundHeight || !this.group.visible) return; const c = camera.position, now = performance.now(), agl = c.y - (this.gy ?? c.y);
    if (now - this.t > 500) {
      this.t = now; this.gy = R.groundHeight(c.x, c.z) ?? this.gy; this.near = []; const K = new Set(); if (agl < REACH) for (const dx of [-REACH, REACH]) for (const dz of [-REACH, REACH]) K.add(`${Math.floor((c.x + dx + E0) / 1000)}-${Math.floor((N0 - c.z - dz) / 1000)}`);
      for (const k of this.tiles.keys()) if (!K.has(k) && this.tiles.size > 9) this.tiles.delete(k);
      for (const k of K) { let T = this.tiles.get(k); if (!T) { if (!covered(+k.slice(0, 4), +k.slice(5), HAS.roadsG)) continue; this.tiles.set(k, T = { lines: [] }); this.worker.postMessage({ k, url: new URL(`${MAP}roads/g/${k}.json`, import.meta.url).href, alt: new URL(`./data/roads/g/${k}.json`, import.meta.url).href, walk: [...WALK] }); }
        for (const l of T.lines) { const b = l.box, d = Math.hypot(Math.max(b[0] - c.x, 0, c.x - b[2]), Math.max(b[1] - c.z, 0, c.z - b[3])); if (d < REACH) { l.d = d; this.near.push(l); } } }
      this.near.sort((a, b) => a.d - b.d); this.q = this.near.filter((l) => !l.G || now - l.t > (l.d < 80 ? 4000 : 15000));
    }
    const t0 = performance.now(); while (this.q.length && performance.now() - t0 < (window.life?.hurry ? 5 : .4)) { if (!this._ground(this.q[0], t0)) break; this.q.shift(); }
    for (const m of this.M) if (m) m.count = 0; const clock = window.__trafficT ?? Date.now() / 1000, night = SU.uSunDir.value.y < -.05; let all = 0; camera.getWorldDirection(this.dir ||= new THREE.Vector3());
    for (const l of this.near) if (l.G) for (let i = 0; i < l.N; i++) {
      const id = l.id + i * 17.3, r = hash(id), r2 = hash(id + 5.1); if (night && r2 > .3) continue; const rest = r2 < .12, v = rest ? 0 : 1.05 + r * .5, u = (r * 977 + i * l.L * 2 / l.N + clock * v) % (2 * l.L), way = u < l.L ? 1 : -1, s = way > 0 ? u : 2 * l.L - u, f = s / l.L * (l.m - 1), a = Math.min(l.m - 2, Math.floor(f)), t = f - a;
      let ux = l.X[a + 1] - l.X[a], uz = l.Z[a + 1] - l.Z[a]; const n = Math.hypot(ux, uz) || 1; ux *= way / n; uz *= way / n; const off = .15 + r2 * .45, x = l.X[a] + (l.X[a + 1] - l.X[a]) * t - uz * off, z = l.Z[a] + (l.Z[a + 1] - l.Z[a]) * t + ux * off, dx = x - c.x, y = l.G[a] + (l.G[a + 1] - l.G[a]) * t, dy = y - c.y, dz = z - c.z, D = Math.hypot(dx, dy, dz);
      if (D > REACH || (D > 12 && dx * this.dir.x + dy * this.dir.y + dz * this.dir.z < D * .2)) continue; const k = pick(hash(id + 9.7), l.wild); let m = this.M[k];
      if (!m) { m = this.M[k] = new THREE.InstancedMesh(figure(KINDS[k][0]), this.mat, MAX); m.frustumCulled = false; m.count = 0; m.who = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); m.who.setUsage(THREE.DynamicDrawUsage); m.geometry.setAttribute('iWho', m.who); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); }
      if (m.count >= MAX) continue; if (rest) { const q = r * 6.283; ux = Math.sin(q); uz = Math.cos(q); }
      const h = KINDS[k][3] * (.95 + .1 * hash(id + 2.2)) * Math.min(1, (REACH - D) / 25), A = m.instanceMatrix.array, o = m.count * 16; A[o] = uz * h; A[o + 1] = 0; A[o + 2] = -ux * h; A[o + 3] = 0; A[o + 4] = 0; A[o + 5] = h; A[o + 6] = 0; A[o + 7] = 0; A[o + 8] = ux * h; A[o + 9] = 0; A[o + 10] = uz * h; A[o + 11] = 0; A[o + 12] = x; A[o + 13] = y + .02; A[o + 14] = z; A[o + 15] = 1;
      m.who.setXYZ(m.count, r * 97 + r2 * 13, s * 4.4 / KINDS[k][3], rest ? 0 : .5); m.count++; all++;
    }
    for (const m of this.M) if (m) { m.visible = m.count > 0; if (!m.count) continue; for (const [q, w] of [[m.instanceMatrix, 16], [m.who, 3]]) { q.clearUpdateRanges(); q.addUpdateRange(0, m.count * w); q.needsUpdate = true; } }
    this.stats.people = all; this.stats.ms += (performance.now() - now - this.stats.ms) * .05;
  }
}
