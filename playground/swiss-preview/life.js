// Everyday life: small scenes that happen wherever somebody is looking. The ground around the camera is looked at in squares of 128 m
// (what grows there, how far to the next house, road, wood, water); every scene of lifescenes.js says what kind of place it needs and is
// put where such a place really is. Nothing exists far from the camera, everything is drawn with three draw calls (lifekit.js).
import { roadsAt } from './meadowlife.js?v=c1227j';
import * as THREE from 'three';
import { Pen, rnd } from './lifekit.js?v=c1227j';
import { Yards } from './yards.js?v=c1227j';
import { SCENES } from './lifescenes.js?v=c1227j';
import { tileProbe } from './fields.js?v=c1227j';
import { U as SU } from './shaders.js?v=c1227j';
import { C } from './landcover.js?v=18';
const { min, max, abs, hypot, floor, round, sin, cos, atan2, PI } = Math;
const P = 128, ST = 4, MA = 7, G = P / ST + 2 * MA, REACH = 300, AROUND = 230;   // square, sampling step, margin (cells), cells a side
const GRASS = new Set([C.HAY, C.HAY_EXT, C.PASTURE, C.ALP, C.LITTER, C.FALLOW, C.OTHER, C.SCRUB]), CROP = new Set([C.MAIZE, C.CEREAL, C.POTATO, C.BEET, C.ARABLE, C.VEG]);

/** distance field in metres from the marked cells */
function dist(mark) {
  const D = new Float32Array(G * G).fill(999); for (let i = 0; i < G * G; i++) if (mark(i)) D[i] = 0; const a = ST, b = ST * 1.414;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const k = j * G + i; let v = D[k]; if (i) v = min(v, D[k - 1] + a); if (j) { v = min(v, D[k - G] + a); if (i) v = min(v, D[k - G - 1] + b); if (i < G - 1) v = min(v, D[k - G + 1] + b); } D[k] = v; }
  for (let j = G - 1; j >= 0; j--) for (let i = G - 1; i >= 0; i--) { const k = j * G + i; let v = D[k]; if (i < G - 1) v = min(v, D[k + 1] + a); if (j < G - 1) { v = min(v, D[k + G] + a); if (i < G - 1) v = min(v, D[k + G + 1] + b); if (i) v = min(v, D[k + G - 1] + b); } D[k] = v; }
  return D;
}
/** which way a distance field falls: yaw towards what it measures */
const toward = (D, k) => atan2(D[k - 1] - D[k + 1], D[k - G] - D[k + G]);

const SOLID = (c) => c === C.SEALED || c === C.PATH;
/** asphalt, paving or gravel under the whole scene */
const paved = (s, k, r) => { if (!SOLID(s.c[k])) return false; let n = 0; const q = r * .75 / ST; for (let i = 0; i < 8; i++) { const c = s.c[k + round(sin(i * PI / 4) * q) + round(cos(i * PI / 4) * q) * G]; if (SOLID(c) || c === C.ROAD) n++; } return n >= 7; };
/** kinds of places: (s, k, r) => fits; s: square with fields H house, R road, F wood, W water, O any obstacle, c class, n steepness (1 flat), y height */
const PLACE = {
  garden: (s, k, r) => s.free[k] && !CROP.has(s.c[k]) && s.H[k] > 5 && s.H[k] < 17 && s.O[k] > r && s.n[k] > .965,
  meadow: (s, k, r) => s.green(k) && s.O[k] > r + 2 && s.H[k] > 24 && s.n[k] > .94,
  pasture: (s, k, r) => s.green(k) && s.O[k] > r + 2 && s.H[k] > 24 && s.n[k] > .9,
  alp: (s, k, r) => s.y[k] > 1150 && s.green(k) && s.O[k] > r + 1 && s.n[k] > .88,
  high: (s, k, r) => s.y[k] > 1650 && s.free[k] && s.O[k] > r && s.n[k] > .82,
  field: (s, k, r) => (CROP.has(s.c[k]) || s.c[k] === C.HAY) && s.O[k] > r + 1 && s.n[k] > .97,
  farm: (s, k, r) => s.free[k] && s.H[k] > 6 && s.H[k] < 20 && s.O[k] > r && s.houses > 2 && s.houses < 45 && s.n[k] > .96 && s.grass > 200,
  orchard: (s, k, r) => (s.c[k] === C.ORCHARD || (s.green(k) && s.H[k] > 12 && s.H[k] < 60 && s.houses < 45)) && s.O[k] > r && s.n[k] > .95,
  vines: (s, k, r) => s.c[k] === C.VINE && s.O[k] > r,
  wood: (s, k) => s.cov[k] === 1 && s.H[k] > 20 && s.R[k] > 5 && s.n[k] > .86,
  edge: (s, k, r) => s.green(k) && s.F[k] > 3 && s.F[k] < 16 && s.R[k] > 10 && s.H[k] > 30 && s.n[k] > .9,
  shore: (s, k) => s.free[k] && s.wide[k] && s.W[k] > 1 && s.W[k] < 9 && s.H[k] > 5 && s.R[k] > 3 && s.n[k] > .93,
  bank: (s, k) => s.cov[k] === 2 && s.D[k] > 4 && s.D[k] < 13,
  lake: (s, k, r) => s.cov[k] === 2 && s.D[k] > r + 8,
  street: (s, k, r) => (s.walk(k) || s.free[k]) && s.R[k] > 3 && s.R[k] < 9 && s.H[k] > r * .7 && s.H[k] < 32 && s.W[k] > 6 && s.n[k] > .97,
  plaza: (s, k, r) => s.H[k] < 34 && s.houses > 25 && s.n[k] > .985 && s.O[k] > r * .8 && paved(s, k, r),   // only where there really is a square
  park: (s, k, r) => s.free[k] && (s.c[k] === C.PARK || s.c[k] === C.GARDEN || (s.houses > 25 && s.green0(k))) && s.O[k] > r && s.H[k] > 9 && s.n[k] > .965,
};
const STALL = new Set(['market', 'cafe', 'chestnuts', 'musician']), HARD = new Set(['carwash', 'roadworks', 'moving']);   // may also stand beside a village street / need asphalt under them
const roadside = (s, k, r) => s.R[k] > r * .8 && s.R[k] < r + 3.5 && s.H[k] > r * .8 && s.H[k] < 22 && s.houses > 12 && s.free[k] && s.W[k] > 6 && s.n[k] > .98;
const FLAT = { playground: .975, recycling: .98, mow: .96, tedder: .93, picnic: .985, summit: .965, cheese: .97, horses: .97, pingpong: .985, coffee: .98, bbq: .98, fountain: .992, market: .988, milk: .97, chess: .99, marmots: .9, foal: .92, hares: .88, chamois: .72, ibex: .72, bear: .85, bearback: .92, catwall: .992, kittens: .96, catfriend: .97, pool: .988, badminton: .975, flowers: .99, stones: .95, anglers: .95, saw: .965, patrol: .985 };   // sat on or set up: only where the ground is level
const SHORT = { garden: .3, park: .35, farm: .3, orchard: .5, meadow: .55, pasture: .6, alp: .7, high: .8, field: .1, edge: .6, wood: .7, shore: .55, vines: .5, path: 1 };   // the grass is this much shorter there
const WILD = { marmots: 70, ibex: 90, chamois: 80, deerwood: 50, roe: 45, foxcubs: 60, foxmouse: 35, hares: 45, badger: 45, boar: 60, eagle: 80 };   // shy: this far from the next house (metres)
const FACE = { garden: 'H', farm: 'H', street: 'R', plaza: 'H', edge: 'F', shore: 'W', bank: 'D' };   // the back of the scene is turned to this (shore: the front)

// How much goes on. A square is 128 m wide (1.6 ha): most of them are quiet, as in real life. Each kind of thing has its own expected number
// per square, so a lake is not full of boats because nothing else fits there. Cinema mode (rich) looks for subjects and gets more.
const WILDLIFE = new Set(['marmots', 'foxmouse', 'roe', 'stag', 'deerwood', 'foxcubs', 'boars', 'badger', 'squirrel', 'hares', 'hedgehogs', 'ibex', 'chamois', 'stork', 'crows', 'bear', 'bearback']);
const STOCK = new Set(['cows', 'sheep', 'horses', 'foal', 'trough', 'pigs', 'goatfarm', 'chickens', 'calves']), PETS = new Set(['cat', 'catwall', 'catfriend', 'kittens', 'catpath', 'catround', 'catyard', 'catlane']);
const group = (d) => d.group ||= WILDLIFE.has(d.id) ? 'wild' : STOCK.has(d.id) ? 'stock' : PETS.has(d.id) ? 'pets' : d.place === 'lake' ? 'boats' : d.id === 'ducks' || d.id === 'swans' || d.id === 'heron' ? 'birds' : d.place === 'shore' || d.place === 'bank' ? 'shore' : 'folk';
const amounts = (s) => { const w = s.water / (G * G), h = s.houses; return {   // houses, water: cells of 16 m² in the 3.4 ha that were looked at
  boats: w > .25 ? .1 * w : 0, birds: s.water > 60 ? .15 : 0, shore: s.water > 60 && w < .9 ? (h > 25 ? .25 : .1) : 0,
  folk: h > 300 ? .8 : h > 25 ? .6 : h > 3 ? .3 : .07, stock: s.grass > 200 ? (h > 120 ? .05 : .28) : 0, wild: h > 25 ? .03 : .07, pets: h > 4 ? .12 : 0 }; };
// days out, festivals and old customs: only this share of the times an everyday thing would happen
const RARE = { bear: .03, bearback: .03, alpabzug: .04, wrestling: .04, flagthrow: .1, balloon: .05, band: .1, market: .25, birthday: .25, loghorse: .08, scouts: .15, treehouse: .2, telescope: .1, flagpole: .15, musician: .3, juggler: .1, chess: .3, skaters: .5, tourists: .5, painter: .15, sowing: .05, scythe: .25, hay: .3, milk: .1, milkcans: .1, cheese: .3, goatdrive: .15, sheepdog: .2, herding: .3, riders: .5, moving: .2, roadworks: .4, patrol: .3, kindergarten: .3, schoolkids: .5, forestkids: .3, yoga: .3, stork: .3, stag: .4, boars: .4, badger: .4, paraglider: .2, kite: .4, eight: .3, netfisher: .3, chestnuts: .1, vintage: .3, plough: .5, robot: .6, pool: .5, badminton: .5, hedgehogs: .4, sheddoor: .5, jump: .4, dam: .4 };

export class Life {
  constructor(scene, terrain, roads) {
    this.terrain = terrain; this.roads = roads; this.pen = new Pen(scene); this.yards = new Yards(scene, this); this.squares = new Map(); this.scenes = []; this.seen = new Map(); this.on = true; this.rich = 0; this.stats = { scenes: 0, drawn: 0, ms: 0, blocks: 0 }; this.only = null; this._f = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._s = new THREE.Sphere(); this.tick = 0; this.seed = floor(Date.now() / 6e5);
    this.pen.on = (x, z, a = 0, dy = 0, s = 1) => { const S = this.pen.S, c = S.c, k = S.s; return this.pen.base(S.x + c * x + k * z, S.y(x, z) + dy, S.z - k * x + c * z, S.yaw + a, s); };
  }
  setVisible(v) { this.on = v; this.pen.group.visible = v; }
  clear() { for (const s of this.squares.values()) this.yards.drop(s); this.squares.clear(); this.scenes = []; }
  _probe(x, z) {
    let b = null; for (const arr of [this.terrain.drawn, this.terrain.hmCover]) for (const m of arr) { const n = m.userData.node; if (!n.lc || !n.qm || n.z < 15) continue; const q = n.box; if (x < q.min.x || x > q.max.x || z < q.min.z || z > q.max.z) continue; if (!b || n.z > b.z) b = n; } return b;
  }
  /** look at one square, a few rows at a time. Returns null when the ground is not there yet */
  * _survey(key, X, Z) {
    if (window.__housesDue?.() && (this.held = (this.held || 0) + 1) < (this.hurry ? 40 : 5)) return null; this.held = 0;   // the houses first
    const s = { key, X, Z, c: new Uint8Array(G * G), cov: new Uint8Array(G * G), y: new Float32Array(G * G), n: new Float32Array(G * G), h: new Uint8Array(G * G), trees: [], water: 0, houses: 0, grass: 0 }, x0 = X - MA * ST + ST / 2, z0 = Z - MA * ST + ST / 2; s.x0 = x0; s.z0 = z0; let miss = 0, node = null, pr = null;
    for (let j = 0; j < G; j++) { for (let i = 0; i < G; i++) { const k = j * G + i, x = x0 + i * ST, z = z0 + j * ST; let g = null; if (!node || !node.lc || !(g = pr.at(x, z))) { node = this._probe(x, z); if (node) { pr = tileProbe(node); g = pr.at(x, z); } } if (!g) { miss++; s.c[k] = 255; continue; } s.y[k] = g.y; s.n[k] = g.ny; const q = pr.lc(x, z); s.c[k] = q >= 0 && pr.data ? pr.data[q] : 0; s.cov[k] = pr.cover(x, z); } if (j % 3 === 2) yield; if (miss > 60) return null; }
    const x1 = x0 + G * ST, z1 = z0 + G * ST;
    for (const f of window.buildings?.footprints?.() || []) { if (f.ox > x1 + 300 || f.ox < x0 - 1300 || f.oz > z1 + 1300 || f.oz < z0 - 1300) continue; const T = f.tris; let n = 0;
      for (let q = 0; q < T.length; q += 6) { if (++n % 1500 === 0) yield; const ax = T[q] + f.ox, az = T[q + 1] + f.oz, bx = T[q + 2] + f.ox, bz = T[q + 3] + f.oz, cx = T[q + 4] + f.ox, cz = T[q + 5] + f.oz, mx = min(ax, bx, cx), Mx = max(ax, bx, cx), mz = min(az, bz, cz), Mz = max(az, bz, cz); if (Mx < x0 || mx > x1 || Mz < z0 || mz > z1) continue; const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (abs(d) < .5) continue;
        for (let j = max(0, floor((mz - z0) / ST + .5)); j <= min(G - 1, floor((Mz - z0) / ST + .5)); j++) for (let i = max(0, floor((mx - x0) / ST + .5)); i <= min(G - 1, floor((Mx - x0) / ST + .5)); i++) { const x = x0 + i * ST, z = z0 + j * ST, u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d; if (u > -.25 && v > -.25 && u + v < 1.25) s.h[j * G + i] = 1; } } }
    yield; for (const t of window.forest?.tiles?.values() || []) { const d = t.d; if (!d?.T || d.x0 > x1 || d.x0 + 1000 < x0 || d.z0 > z1 || d.z0 + 1000 < z0) continue; const T = d.T; for (let k = 0; k < d.n; k++) { if ((k & 4095) === 4095) yield; if (T.x[k] > x0 && T.x[k] < x1 && T.z[k] > z0 && T.z[k] < z1 && !(t.inB && t.inB[k])) s.trees.push(T.x[k], T.z[k], T.h[k], T.r[k]); } }
    yield; const road = (k) => s.c[k] === C.ROAD || s.c[k] === C.RAIL, on = window.streets?.on; for (let k = 0; k < G * G; k++) { if (s.h[k]) s.houses++; if (s.cov[k] === 2) s.water++; if (GRASS.has(s.c[k])) s.grass++; }
    s.free = new Uint8Array(G * G); for (let k = 0; k < G * G; k++) s.free[k] = s.c[k] < 25 && !s.h[k] && s.cov[k] === 0 ? 1 : 0;
    s.H = dist((k) => s.h[k]); s.R = dist(road); s.F = dist((k) => s.cov[k] === 1); yield; s.W = dist((k) => s.cov[k] === 2); s.D = dist((k) => s.cov[k] !== 2); { // water that is more than a brook: a cell 6 m or more from the land within 14 m
      s.wide = new Uint8Array(G * G); for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) if (s.D[j * G + i] >= 7 && s.cov[j * G + i] === 2) for (let b = max(0, j - 4); b <= min(G - 1, j + 4); b++) for (let a = max(0, i - 4); a <= min(G - 1, i + 4); a++) s.wide[b * G + a] = 1; }
    s.O = dist((k) => s.h[k] || road(k) || s.cov[k] || s.c[k] === 255 || s.c[k] === C.TRACK); yield;
    s.green0 = (k) => s.c[k] === 0 || GRASS.has(s.c[k]); s.green = (k) => s.free[k] && (GRASS.has(s.c[k]) || (s.c[k] === 0 && s.houses < 12 && s.H[k] > 30)); s.walk = (k) => (s.c[k] === C.SEALED || s.c[k] === 0 || s.c[k] === C.PATH) && !s.h[k] && s.cov[k] === 0;
    return s;
  }
  _trunk(s, x, z, r) { const T = s.trees; for (let i = 0; i < T.length; i += 4) if ((T[i] - x) ** 2 + (T[i + 1] - z) ** 2 < r * r) return true; return false; }
  /** put scenes into a square */
  * _job(key, X, Z) { const s = yield* this._survey(key, X, Z); if (!s) return null; this.squares.set(key, s); yield; yield* this._fill(s); return s; }
  * _fill(s) {   // a scene at a time: a whole square in one go held up the picture for 50 ms
    this.onR = roadsAt();
    let h = 0; for (const c of s.key) h = (h * 31 + c.charCodeAt(0)) | 0; const r = rnd(h + this.seed * 7919), cells = []; s.list = []; for (let j = MA; j < G - MA; j++) for (let i = MA; i < G - MA; i++) cells.push(j * G + i);
    for (let i = cells.length - 1; i > 0; i--) { const j = floor(r() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    const all = SCENES.filter((d) => !this.only || this.only.includes(d.id)), rich = this.rich || this.only, A0 = amounts(s), left = {}; let sum = 0; for (const g in A0) sum += left[g] = rich ? 9 : floor(A0[g] + r()); if (!sum) return; const defs = all.filter((d) => !d.extra && left[group(d)] > 0 && (rich || r() < (RARE[d.id] ?? 1))).map((d) => ({ d, u: Math.pow(r(), (1 + (rich ? 1.5 : .6) * (this.seen.get(d.id) || 0)) / d.w) })).sort((a, b) => b.u - a.u).map((e) => e.d), A = window.__fields, half = G * ST / 2; s.air = !!A?.near?.(s.x0 + half, s.z0 + half, 330); const want = s.air ? 1 : this.only ? 9 : this.rich ? (s.water > G * G * .7 ? 1 : 2) : 9;   /* round an airfield hardly anybody is about */
    for (const d of defs) { if (s.list.length >= want) break; const gr = group(d); if (left[gr] < 1) continue; const S = d.place === 'path' ? this._onPath(s, d, r) : this._spot(s, d, r, cells); yield; if (this.squares.get(s.key) !== s) return; if (!S) continue; left[gr]--; s.list.push(S); this.scenes.push(S); this.seen.set(d.id, (this.seen.get(d.id) || 0) + 1); if (d.lone) return; }
    if (s.houses > 4 && !s.air) for (const d of all.filter((d) => d.extra && r() < (rich ? .15 : .04))) { const S = d.place === 'path' ? this._onPath(s, d, r) : this._spot(s, d, r, cells); if (S) { s.list.push(S); this.scenes.push(S); this.seen.set(d.id, (this.seen.get(d.id) || 0) + 1); } }   // the cats
  }
  _spot(s, d, r, cells) {
    const f = PLACE[d.place]; if (!f) { console.warn('no place', d.place); return null; } const R = d.r || 4;
    for (let q = 0, n = 0; q < cells.length && n < 14; q++) { const k = cells[q]; if (!f(s, k, R) && !(STALL.has(d.id) && q > cells.length * .4 && roadside(s, k, R))) continue; if (HARD.has(d.id) && !SOLID(s.c[k])) continue; if (d.if && !d.if(s, k)) continue; if (s.H[k] < (WILD[d.id] || 0)) continue; if (s.n[k] < (FLAT[d.id] ?? (d.place === 'wood' ? .8 : .9)) || s.y[k] > SU.uSnowLine.value - 350) continue; if ((d.id === 'jump' && s.water < 500) || (d.place === 'bank' && s.water < 60)) continue; if (!/lake|bank|shore/.test(d.place) && s.W[k] < R + 2) continue; n++; const x = s.x0 + (k % G) * ST, z = s.z0 + floor(k / G) * ST;
      if (this.scenes.some((o) => hypot(o.x - x, o.z - z) < R + o.r + 3)) continue; if (d.place !== 'lake' && d.place !== 'bank' && this._trunk(s, x, z, d.place === 'wood' ? 2 : min(R, 5) + .8)) continue; if (window.__tarmac?.(x, z) || (s.air && window.__fields.near(x, z, 240))) continue; if (d.place !== 'lake' && this.yards.near(x, z, R + .8)) continue; if (this._asphalt(x, z, d.place === 'plaza' || d.place === 'street' ? 0 : min(R, 7))) continue;
      const F = FACE[d.place], D = F && s[F]; let yaw = D ? toward(D, k) + (d.place === 'shore' ? 0 : PI) : r() * 2 * PI; let X = x, Z = z; if (d.place === 'shore') { const go = s.W[k] - 3.2; X += sin(yaw) * go; Z += cos(yaw) * go; if (this._trunk(s, X, Z, 2)) continue; } if (d.spin) yaw += (r() - .5) * d.spin;
      return this._make(d, X, Z, yaw, R, r, s, k); }
    return null;
  }
  /** roads, car parks and paths as they are drawn, r around (x, z) */
  _asphalt(x, z, r) { const f = this.onR; if (r) for (let i = 0; i < 8; i++) { const c = this._cell(x + sin(i * PI / 4) * r, z + cos(i * PI / 4) * r); if (c && c[0].c[c[1]] >= 26 && c[0].c[c[1]] !== C.BUILDING) return true; } if (!f) return false; if (f(x, z)) return true; if (r) for (let i = 0; i < 8; i++) if (f(x + sin(i * PI / 4) * r, z + cos(i * PI / 4) * r) || f(x + sin(i * PI / 4) * r * .5, z + cos(i * PI / 4) * r * .5)) return true; return false; }
  /** the streets of a place sometimes arrive after its scenes: nobody sets up a table on the road */
  onRoad(S) { if (S.line || S.d.place === 'lake') return false; this.onR = roadsAt() || this.onR; const f = this.onR; if (!f) return false; if (S.flat) return f(S.x, S.z); if (/shore|bank/.test(S.d.place)) { const a = sin(S.yaw), b = cos(S.yaw); return [0, 2, 4, 7].some((d) => f(S.x + a * d, S.z + b * d)); } return this._asphalt(S.x, S.z, min(S.r, 7)); }
  _onPath(s, d, r) {
    const L = (window.people?.near || []).filter((l) => l.G && l.L > (d.len || 50) && (!d.wild || l.wild === 2) && (!d.town || l.wild === 1)); if (!L.length) return null;
    for (let t = 0; t < 6; t++) { const l = L[floor(r() * L.length)], a = floor(r() * (l.m - 1)), x = l.X[a], z = l.Z[a]; if (x < s.X || x >= s.X + P || z < s.Z || z >= s.Z + P || this.scenes.some((o) => hypot(o.x - x, o.z - z) < 12)) continue; if (d.alt && l.G[a] < d.alt) continue; const S = this._make(d, x, z, 0, d.r || 5, r, s, 0); S.line = l; S.s0 = l.L * a / (l.m - 1); S.way = r() < .5 ? 1 : -1; return S; }
    return null;
  }
  _make(d, x, z, yaw, r, u, s, k) {
    const S = { d, x, z, yaw, r, c: cos(yaw), s: sin(yaw), t0: u() * 600, sq: s, k, born: performance.now(), gt: 0, alt: s.y[k], town: s.houses > 40 }, n = S.gn = /plaza|street/.test(d.place) ? 17 : 9, R = S.gr = r + 5, g = S.g = new Float32Array(n * n); S.gy = this._g(x, z) ?? s.y[k] ?? 0; S.job = 0; g.fill(S.gy);
    S.y = (a, b) => { const X = S.c * a + S.s * b, Z = -S.s * a + S.c * b, i = max(0, min(n - 1.001, (X / R + 1) / 2 * (n - 1))), j = max(0, min(n - 1.001, (Z / R + 1) / 2 * (n - 1))), p = i | 0, q = j | 0, u = i - p, v = j - q; if (X > R || X < -R || Z > R || Z < -R) return this._far(S, S.x + X, S.z + Z); const o = q * n + p; return (g[o] * (1 - u) + g[o + 1] * u) * (1 - v) + (g[o + n] * (1 - u) + g[o + n + 1] * u) * v; };
    S.flat = /plaza|street/.test(d.place); S.draw = d.make(S, rnd(floor(u() * 1e9))); S.pos = [x, S.gy, z]; return S;
  }
  _g(x, z) { return this.roads()?.groundHeight?.(x, z) ?? this.terrain.heightAt(x, z); }
  _cell(x, z) { const s = this.squares.get(`${floor(x / P)}:${floor(z / P)}`); return s && s.h ? [s, floor((z - s.z0) / ST + .5) * G + floor((x - s.x0) / ST + .5)] : null; }
  onRails(x, z) { const c = this._cell(x, z); if (!c) return false; const [s, k] = c; return s.c[k] === C.RAIL || s.c[k - 1] === C.RAIL || s.c[k + 1] === C.RAIL || s.c[k - G] === C.RAIL || s.c[k + G] === C.RAIL; }
  houseDist(x, z) { const c = this._cell(x, z); return c ? c[0].H[c[1]] : null; }
  houseAt(x, z) { const c = this._cell(x, z); return c ? c[0].h[c[1]] : 0; }
  /** 0 land, 1 wood, 2 water */
  coverAt(x, z) { const c = this._cell(x, z); if (c) return c[0].cov[c[1]]; const n = this._probe(x, z); if (!n) return 0; if (this._pn !== n) { this._pn = n; this._pp = tileProbe(n); } return this._pp.cover(x, z); }
  placeOf(id) { return SCENES.find((d) => d.id === id)?.place; }
  _far(S, x, z) { const M = S.gm ||= new Map(), k = Math.round(x) * 100003 + Math.round(z); let y = M.get(k); if (y === undefined) { if (M.size > 4000) M.clear(); M.set(k, y = this._g(x, z) ?? S.gy); } return y; }
  /** to the real waterline: the 4 m cells only say roughly where the water begins. False: no clean shore here */
  _shore(S) {
    const node = this._probe(S.x, S.z); if (!node) return null; const pr = tileProbe(node), a = sin(S.yaw), b = cos(S.yaw), w = []; for (let i = 0; i <= 72; i++) { const t = (i - 36) / 2; const g0 = this._g(S.x + a * (t - .7), S.z + b * (t - .7)), g1 = this._g(S.x + a * (t + .7), S.z + b * (t + .7)); w.push(pr.cover(S.x + a * t, S.z + b * t) === 2 && abs((g0 ?? 0) - (g1 ?? 0)) > .13 ? 1 : pr.cover(S.x + a * t, S.z + b * t)); } /* the water map reaches a little up the bank: there it is beach (terrain.js) */ let best = null;
    for (let i = 7; i < 66; i++) { if (w[i] === 2 || w[i + 1] !== 2) continue; let ok = 1; for (let q = 0; q < 7; q++) if (w[i - q] === 2 || (q < 6 && w[i + 1 + q] !== 2)) ok = 0; if (ok && (best === null || abs(i - 36) < abs(best - 36))) best = i; } if (best === null) return false;
    const t = (best - 36) / 2 + .25 + (S.d.place === 'shore' ? -1.7 : 3.2); S.x += a * t; S.z += b * t; S.pos[0] = S.x; S.pos[2] = S.z; if (S.d.place === 'bank' || S.d.id === 'stones') { const y0 = this._g(S.x + a * 5, S.z + b * 5); for (const q of [-6, 6]) { const y1 = this._g(S.x + a * 5 + b * q, S.z + b * 5 - a * q); if (y0 == null || y1 == null || abs(y1 - y0) > .22) return false; } }   // birds and boats want still water, not a mountain torrent
    if (S.d.place === 'bank') for (const [q, e] of [[2.6, 0], [-2.6, 0], [0, 2.6], [0, -2.6], [0, 0]]) if (pr.cover(S.x + q, S.z + e) !== 2) return false; if (S.d.place === 'shore') { const g0 = this._g(S.x + a * 5, S.z + b * 5); if (g0 == null || [2, 5, 8].every((e) => abs((this._g(S.x - a * e, S.z - b * e) ?? g0) - g0) < .06)) return false; }   // as level as the lake: unmapped water, no land
    if (S.d.place === 'shore') for (const e of [3, 6, 9]) for (const q of [-3, 0, 3]) if (pr.cover(S.x - a * e + b * q, S.z - b * e - a * q) === 2) return false;   // real land behind, not a post or a strip in the lake
    if (S.d.place === 'shore') for (const e of [-.55, .55]) if (pr.cover(S.x + b * S.r * e, S.z - a * S.r * e) === 2) return false;   // the bank curves: the ones at the sides would stand in the water
    return !(S.d.place === 'shore' && this._trunk(S.sq, S.x, S.z, 1.6));
  }
  _drop(S) { this.scenes = this.scenes.filter((o) => o !== S); S.sq.list = S.sq.list.filter((o) => o !== S); S.job = 0; return true; }
  _ground(S) { if (!S.fit && (S.d.place === 'shore' || S.d.id === 'jump')) { const q = this._shore(S); if (q === null) { if ((S.wait = (S.wait || 0) + 1) > 400) return this._drop(S); return false; } S.fit = 1; if (!q) return this._drop(S); }   // no water map yet: later
    const n = S.gn, R = S.gr; for (let q = 0; q < 14 && S.job < n * n; q++, S.job++) { const i = S.job % n, j = floor(S.job / n), y = this._g(S.x + (i / (n - 1) * 2 - 1) * R, S.z + (j / (n - 1) * 2 - 1) * R); if (y != null) S.g[S.job] = y; } if (S.job >= n * n) { S.gt = performance.now(); S.gy = S.g[(n * n) >> 1]; S.pos[1] = S.gy; S.gm?.clear(); if (this.onRoad(S)) return this._drop(S); if (S.flat || FLAT[S.d.id] > .95) { let bad = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = (i / (n - 1) * 2 - 1) * R, b = (j / (n - 1) * 2 - 1) * R; if (hypot(a, b) > S.r + .5) continue; const y = S.g[j * n + i], w = R * 2 / (n - 1); if ((i && abs(y - S.g[j * n + i - 1]) > w * .38) || (j && abs(y - S.g[(j - 1) * n + i]) > w * .38)) bad++; if (S.flat && ((i && i < n - 1 && abs(S.g[j * n + i - 1] + S.g[j * n + i + 1] - 2 * y) > .13) || (j && j < n - 1 && abs(S.g[(j - 1) * n + i] + S.g[(j + 1) * n + i] - 2 * y) > .13))) bad++; } if (bad > (S.flat ? 1 : 0)) return this._drop(S); } S.ok = true; S.job = 0; return true; } return false; }
  /** a place d metres along the path of a scene (ping-pong); [x, y, z, yaw] in the world */
  along(S, d, off = 0) {
    const l = S.line, L = l.L, T = 2 * L; let u = ((S.s0 * S.way + (S.way < 0 ? T : 0) + d) % T + T) % T; const w = u < L ? 1 : -1, s = w > 0 ? u : T - u, f = s / L * (l.m - 1), a = min(l.m - 2, floor(f)), t = f - a; let ux = l.X[a + 1] - l.X[a], uz = l.Z[a + 1] - l.Z[a]; const n = hypot(ux, uz) || 1; ux *= w / n; uz *= w / n; const G = l.G; return [l.X[a] + (l.X[a + 1] - l.X[a]) * t - uz * off, G[a] + (G[a + 1] - G[a]) * t + .02, l.Z[a] + (l.Z[a + 1] - l.Z[a]) * t + ux * off, atan2(ux, uz)];
  }
  update(camera) {
    const c = camera.position, now = performance.now(), W = (window.__trafficT ?? Date.now() / 1000) % 1e6; this.camera = camera; if (!this.on || !this.terrain.drawn.length) return; if (this.tick++ % 12 === 0) this.gy = this.terrain.heightAt(c.x, c.z) ?? this.gy; const agl = c.y - (this.gy ?? c.y), low = agl < 260;
    if (low) {
      if (!this.job && (this.hurry || this.tick % 4 === 0)) { let best = null, bd = AROUND; const px = floor(c.x / P), pz = floor(c.z / P); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const key = `${px + i}:${pz + j}`, q = this.squares.get(key); if (q && !(q.wait && now > q.wait)) continue; const d = hypot((px + i + .5) * P - c.x, (pz + j + .5) * P - c.z); if (d < bd) { bd = d; best = [key, (px + i) * P, (pz + j) * P]; } } if (best) this.job = [best[0], this._job(...best)]; }
      if (this.job) { let v; do v = this.job[1].next(); while (!v.done && performance.now() - now < (this.hurry ? 7 : .8)); if (v.done) { const s = v.value; if (s) { if (s.houses > 2) window.__meadow?.regrow(s.X, s.Z, s.X + P, s.Z + P); } else this.squares.set(this.job[0], { wait: now + (this.hurry ? 250 : 500), X: 0, Z: 0 }); this.job = null; } }
    }
    if (this.tick % 40 === 0) { for (const [k, s] of this.squares) { if (s.wait) { if (now > s.wait + 5000) this.squares.delete(k); continue; } if (hypot(s.X + P / 2 - c.x, s.Z + P / 2 - c.z) > 520 && !s.hold) { this.yards.drop(s); this.squares.delete(k); if (s.list.length) this.scenes = this.scenes.filter((S) => S.sq !== s); } } }
    const p = this.pen; p.begin(c); this._f.setFromProjectionMatrix(this._m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); let n = 0, g = null;
    if (low || this.rich) for (const S of this.scenes) {
      const dx = S.pos[0] - c.x, dz = S.pos[2] - c.z, D = hypot(dx, S.pos[1] - c.y, dz); S.dist = D; if (D > (S.d.reach || REACH)) continue; if ((!S.ok || now - S.gt > (D < 80 ? 2500 : 9000)) && (!g || !S.ok && g.ok || D < g.dist && !(!g.ok && S.ok))) g = S;
      this._s.center.set(S.pos[0], S.pos[1] + 1, S.pos[2]); this._s.radius = (S.d.view || S.r) + 3; if (!this._f.intersectsSphere(this._s)) { if (S.line) this._follow(S, W); continue; } if (!S.ok) continue; n++; p.S = S; p.lod = D > 42 ? 1 : 0; const t = W + S.t0;
      try { if (S.line) this._follow(S, W); S.draw(p, t, this); } catch (e) { if (!S.bad) { S.bad = 1; console.error('scene ' + S.d.id, e); } }
    }
    p.end(); this.yards.update(camera); if (this.tick % 20 === 0 || this.hurry) this._cut(c); if (g) { const q0 = performance.now(); this._ground(g); if (!this.hurry) for (let q = 0; q < 12 && performance.now() - q0 < .35; q++) { let o = g.ok ? null : g; if (!o || !this.scenes.includes(o)) { let bd = REACH; for (const S of this.scenes) if (!S.ok && (S.dist ?? 1e9) < bd) { bd = S.dist; o = S; } } if (!o) break; this._ground(o); } } if (this.hurry) for (let q = 0; q < 6; q++) { const o = this.scenes.find((S) => !S.ok); if (o) this._ground(o); } this.stats.scenes = this.scenes.length; this.stats.drawn = n; this.stats.blocks = p.L[0].n; this.stats.ms += (performance.now() - now - this.stats.ms) * .05;
  }
  /** the grass is short where something happens */
  _cut(c) { const C = window.__cut; if (!C) return; let o = 0; for (const q of this.view || []) C[o++].set(q[0], q[1], q[2], q[3]); const L = this.scenes.filter((S) => S.ok && !S.line && S.d.place !== 'lake' && S.d.place !== 'bank' && S.dist < 75).sort((a, b) => a.dist - b.dist); for (let i = o; i < C.length; i++) { const S = L[i - o]; if (!S) { C[i].set(0, 0, 0, 1); continue; } C[i].set(S.x, S.z, (S.r + 1) * 1.15, S.d.cut ?? SHORT[S.d.place] ?? 1); } }
  /** scenes on a path move along: their middle goes with them */
  _follow(S, W) { const q = this.along(S, ((W - (S.w0 ??= W)) * (S.d.v || 1.2))); S.pos[0] = q[0]; S.pos[1] = q[1]; S.pos[2] = q[2]; S.walked = (W - S.w0) * (S.d.v || 1.2); }
}
