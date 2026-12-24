// Cinema mode: the camera travels through Switzerland by itself. Most of the time it stands on the ground somewhere and watches what
// happens there (life.js), trains and buses go by, now and then a mountain. Everything is the running game, nothing is a film.
import * as THREE from 'three';
import { lv95ToLocal, localToLV95 } from './geo.js?v=c1226j';
const { sin, cos, abs, min, max, hypot, floor, PI, atan2 } = Math, R = Math.random, of = (a) => a[floor(R() * a.length)], ease = (t) => (t = min(1, max(0, t)), t * t * (3 - 2 * t)), mix = (a, b, t) => a + (b - a) * t;
const SHORE = ['Brienz BE', 'Brienz', 'Iseltwald', 'Spiez', 'Thun', 'Weggis', 'Vitznau', 'Brunnen', 'Rapperswil', 'Zug', 'Morges', 'Nyon', 'Vevey', 'Montreux', 'Ascona', 'Locarno', 'Lugano', 'Murten', 'Neuchâtel', 'Estavayer-le-Lac', 'Arbon', 'Romanshorn', 'Kreuzlingen', 'Sarnen', 'Küssnacht', 'Walenstadt', 'Weesen', 'Männedorf', 'Stäfa', 'Rorschach', 'Gersau', 'Meggen', 'Erlach', 'Twann', 'Silvaplana', 'Lungern', 'Sempach', 'Horw', 'Oberhofen', 'Unterseen', 'Flüelen', 'Cully', 'Lutry', 'Rolle', 'Yverdon-les-Bains', 'Grandson', 'Steckborn', 'Stein am Rhein', 'Oberägeri', 'Zürich', 'Luzern', 'Genève', 'Biel/Bienne'];
/** where the camera should stand when that is not in front (radians from the way the scene faces) */
const SIDE = { milk: PI, musician: 1.2, roadworks: -1.1, pingpong: 1.3, market: .8, mow: .9, summit: .3 };
const HOURS = [9.4, 10, 10.6, 11.4, 13.4, 14.2, 15, 15.8, 16.6];
const CSS = `#cine{position:fixed;inset:0;z-index:60;pointer-events:none;color:#f3f5f4;font:15px/1.45 system-ui,sans-serif;opacity:0;transition:opacity .8s}#cine.on{opacity:1}#cine.on .cover{pointer-events:auto}
#cine .cover{position:absolute;inset:0;width:100%;height:100%;opacity:0;transform:scale(1)}#cine .cover.up{opacity:1;transform:scale(1.045);transition:transform 9s linear}#cine .cover.go{opacity:0;transition:opacity var(--f,1.1s) ease-in-out,transform 9s linear;transform:scale(1.045)}
#cine .next{position:absolute;inset:0;display:grid;place-content:center;text-align:center;background:rgba(10,14,17,.42);opacity:0;transition:opacity .7s}#cine .next.up{opacity:1}#cine .next b{font:600 clamp(30px,5vw,64px)/1.05 Newsreader,Georgia,serif;text-shadow:0 2px 26px rgba(0,0,0,.5)}#cine .next span{margin-top:10px;font-size:16px;color:#dfe5e6}
#cine .cap{position:absolute;left:clamp(16px,4vw,56px);bottom:clamp(20px,5vh,48px);text-shadow:0 1px 12px rgba(0,0,0,.65);opacity:0;transform:translateY(6px);transition:opacity .8s,transform .8s}#cine .cap.up{opacity:1;transform:none}#cine .cap b{display:block;font:600 clamp(20px,2.3vw,30px)/1.15 Newsreader,Georgia,serif}#cine .cap span{color:#e3e8e8}
#cine button{position:absolute;right:clamp(16px,4vw,56px);bottom:clamp(20px,5vh,48px);pointer-events:auto;font:600 15px system-ui,sans-serif;color:#fff;background:rgba(12,17,20,.55);border:1px solid rgba(255,255,255,.35);border-radius:999px;padding:11px 20px;min-height:44px;cursor:pointer;transition:opacity .6s,background .2s}#cine button:hover{background:rgba(12,17,20,.8)}#cine button:focus-visible{outline:2px solid #fff;outline-offset:3px}#cine.still button{opacity:0}#cine.still{cursor:none}
body.cine-on>*:not(#gl):not(#cine):not(#hangar){visibility:hidden!important}@media(prefers-reduced-motion:reduce){#cine .cover.up,#cine .cover.go{transform:none}}`;

export class Cinema {
  /** o: { camera, terrain, canvas, setSun, life(), traffic(), roads(), settled(), exit() } */
  constructor(o) {
    Object.assign(this, o); this.on = false; this.run = 0; this.count = new Map(); this.shots = 0; this.log = []; this.p = new THREE.Vector3(); this.q = new THREE.Vector3(); this.near = 1;
    const css = document.createElement('style'); css.textContent = CSS; document.head.append(css); const el = this.el = document.createElement('div'); el.id = 'cine'; el.innerHTML = '<canvas class="cover"></canvas><div class="next" role="status"><b></b><span></span></div><div class="cap"><b></b><span></span></div><button>Fly yourself</button>'; document.body.append(el);
    this.cover = el.querySelector('.cover'); this.nx = el.querySelector('.next'); this.cap = el.querySelector('.cap'); el.querySelector('button').onclick = () => this.stop();
    this._key = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); this.stop(); } else if (e.key === 'ArrowRight' || e.key === ' ') { this.skip = true; e.preventDefault(); } }; this._move = () => { el.classList.remove('still'); clearTimeout(this._mt); this._mt = setTimeout(() => el.classList.add('still'), 2600); };
  }
  async start() {
    if (this.on) return; this.on = true; const run = ++this.run; this.fov0 = this.camera.fov; document.body.classList.add('cine-on'); this.el.hidden = false; requestAnimationFrame(() => this.el.classList.add('on')); addEventListener('keydown', this._key, true); addEventListener('pointermove', this._move); this._move(); const L = this.life(); if (L) L.rich = 1; const sc = window.sched; if (sc) this.ms0 = sc.standMs;
    this.names ||= await fetch(new URL('./data/labels/major.json', import.meta.url)).then((r) => r.json()).catch(() => []); this.towns = this.names.filter((r) => r[1] === 2); this.peaks = this.names.filter((r) => r[1] === 0 && r[4] > 1700); if (!this.towns.length) return this.stop();
    let next = this.plan?.length ? this._pick() : this._first(); while (this.on && run === this.run) { const s = next; next = this._pick(); try { await this._stop(s, next, run); } catch (e) { if (e !== 'off') { console.warn('cinema', e); await new Promise((r) => setTimeout(r, 400)); } } }
  }
  stop() {
    if (!this.on) return; this.on = false; this.run++; const L = this.life(); if (L) { L.rich = 0; L.hurry = 0; L.view = null; this.terrain.low(false); if (window.sched) window.sched.standMs = this.ms0; L.clear(); } this.terrain.eye = null; this.eye(null); this.covered = false; this.shot = null; this.camera.fov = this.fov0; removeEventListener('keydown', this._key, true); removeEventListener('pointermove', this._move); this.el.classList.remove('on'); setTimeout(() => { if (!this.on) this.el.hidden = true; }, 800); document.body.classList.remove('cine-on'); for (const e of [this.nx, this.cap, this.cover]) e.classList.remove('up'); this.exit();
  }
  // ---------- time
  _wait(ms) { const run = this.run; return new Promise((ok, no) => setTimeout(() => (run === this.run ? ok() : no('off')), ms)); }
  async _until(f, most) { const t0 = performance.now(); let ok = 0; while (performance.now() - t0 < most) { await this._wait(60); ok = f() ? ok + 1 : 0; if (ok > 2) return true; } return false; }
  /** the picture freezes (a copy lies over it) until _show */
  async _freeze(first) { this.snap = true; await this._until(() => !this.snap, 500); this.cover.classList.remove('go'); void this.cover.offsetWidth; this.cover.classList.add('up'); this.covered = true; this.cap.classList.remove('up'); }
  after() { if (!this.snap) return; this.snap = false; const c = this.cover, s = this.canvas, k = min(1, 1600 / s.width); c.width = s.width * k; c.height = s.height * k; c.getContext('2d').drawImage(s, 0, 0, c.width, c.height); }
  _show(f = 1.1) { this.covered = false; this.nx.classList.remove('up'); this.cover.style.setProperty('--f', `${f}s`); this.cover.classList.add('go'); this.cover.classList.remove('up'); }
  _say(a, b) { this.cap.children[0].textContent = a; this.cap.children[1].textContent = b; this.cap.classList.add('up'); }
  // ---------- places
  _near(x, z) { const { E, N } = localToLV95(x, z); let b = null, d = 1e9; for (const t of this.towns) { const q = hypot(t[2] - E, t[3] - N); if (q < d) { d = q; b = t; } } return b ? b[0] : ''; }
  /** the first place is near where one is: that is loaded already */
  _first() { const { E, N } = localToLV95(this.camera.position.x, this.camera.position.z), t = this.towns.map((q) => [hypot(q[2] - E, q[3] - N), q]).sort((a, b) => a[0] - b[0]).slice(0, 2).filter((q) => q[0] < 9000); if (!t.length) return this._pick(); const q = of(t)[1], a = R() * 2 * PI, d = R() * 450; return { kind: 'place', name: q[0], E: q[2] + sin(a) * d, N: q[3] + cos(a) * d, h: q[4] }; }
  _pick() {
    if (this.plan?.length) return this.plan.shift();   // for tests: a list of places
    const u = R(), n = this.stops = (this.stops || 0) + 1; if (n % 3 === 0) { const t = of(this.peaks.slice(0, 260)); return { kind: 'epic', name: t[0], E: t[2], N: t[3], h: t[4], note: `${Math.round(t[4])} m` }; }
    if (u < .16) { const t = of(this.peaks), a = R() * 2 * PI, d = 500 + R() * 900; return { kind: 'high', name: t[0], E: t[2] + sin(a) * d, N: t[3] + cos(a) * d, h: t[4] - 200 }; }
    if (u < .38) { const s = of(this.towns.filter((t) => SHORE.includes(t[0]))); if (s) return { kind: 'water', name: s[0], E: s[2], N: s[3], h: s[4] }; }
    const t = of(this.towns), a = R() * 2 * PI, d = R() * 650; return { kind: 'place', name: t[0], E: t[2] + sin(a) * d, N: t[3] + cos(a) * d, h: t[4] };
  }
  /** nearest water around here (metres), from the loaded ground */
  _water(x, z, most) { const L = this.life(); for (let r = 40; r < most; r += 40) { const n = max(8, floor(r / 14)), o = R() * 6; for (let i = 0; i < n; i++) { const X = x + sin(o + i / n * 2 * PI) * r, Z = z + cos(o + i / n * 2 * PI) * r; if (L.coverAt(X, Z) === 2 && L.coverAt(X + 9, Z) === 2 && L.coverAt(X, Z + 9) === 2) return [X, Z]; } } return null; }
  _set(px, py, pz, tx, ty, tz, fov, near) { this.p.set(px, py, pz); this.q.set(tx, ty, tz); this.fov = fov; this.near = near; }
  async _loaded(most, near) { await this._until(() => (near ? this.terrain.nearPending === 0 : this.terrain.viewPending === 0) && this.settled(), most); }
  async _stop(s, next, run) {
    const [x, y, z] = lv95ToLocal(s.E, s.N, s.h), L = this.life(); this.setSun(of(HOURS)); await this._freeze(); this.nx.children[0].textContent = s.name; this.nx.children[1].textContent = s.note || ''; this.nx.classList.add('up'); this.terrain.low(s.kind !== 'epic'); this.terrain.eye = null; this.eye(null); if (s.kind === 'epic') return this._epic(s, x, y, z);
    this.shot = null; this._after = null; const a = R() * 2 * PI; let gx = x, gz = z; this._set(x, y + 60, z, x + sin(a) * 100, y + 10, z + cos(a) * 100, 40, 2); this._hurry(1); await this._until(() => this.terrain.heightAt(gx, gz) != null && this.terrain.nearPending === 0, 6000); let g = this.terrain.heightAt(gx, gz) ?? y;
    if (s.kind === 'water') { const w = this._water(gx, gz, 900); if (w) { [gx, gz] = w; g = this.terrain.heightAt(gx, gz) ?? g; } } this._set(gx, g + 45, gz, gx + sin(a) * 100, g, gz + cos(a) * 100, 40, 2); await this._loaded(4500, true);
    const list = () => L.scenes.filter((S) => S.ok && hypot(S.x - gx, S.z - gz) < 260); await this._until(() => !L.job && list().length > 14, 5000);
    let n = 0; const want = 3 + floor(R() * 3), used = new Set(), T = [];
    for (let i = 0; i < want + 5 && n < want; i++) {
      let c = this._after; if (c) { c.step(0); if (!c.check()) c = null; } this._after = null; c ||= this._choose(i, list, used, s.kind === 'water' && n === 0); if (!c) break; if (n && !this.covered) await this._freeze(); this._hurry(1); this.shot = c; c.t = 0; c.step(0); this._clear(c); for (const S of L.scenes) if (S.sq) S.sq.hold = false; if (!n) await this._until(() => this.houses(), 9000); await this._loaded(n ? 3500 : 6000, n > 0); if (c.S) c.S.sq.hold = true; if (c.check && !c.check()) { this.miss = (this.miss || 0) + 1; used.add(c.id); continue; }
      this._hurry(0); this.shots++; n++; this.log.push({ id: c.id, at: s.name, E: Math.round(c.x + 2645000), N: Math.round(1160000 - c.z) }); this.count.set(c.id, (this.count.get(c.id) || 0) + 1); used.add(c.id); T.push(c.kind); c.t = 0; this.skip = false; this._show(n === 1 ? 1.3 : .7); this._say(c.name, this._near(c.x, c.z)); if (n >= want - 1) this._ahead(next); let more = null; if (n < want) { await this._wait(900); more = this._after = this._choose(i + 1, list, used, false); if (!more?.S || more.S.line) this._after = null; else { more.step(0); if (n < want - 1) this.terrain.eye = { p: this.p.clone(), f: new THREE.Vector3(this.q.x - this.p.x, 0, this.q.z - this.p.z).normalize() }; c.step(c.t); } } await this._play(c, n < want ? 900 : 0);
    }
  }
  _choose(i, list, used, water) { return ((i === 1 || (i === 3 && R() < .5)) && this._vehicle(used)) || this._scene(list(), used, water); }
  /** no bushes and no high grass between the camera and what it watches */
  _clear(c) { const L = this.life(), p = this.p, q = this.q, D = hypot(q.x - p.x, q.z - p.z); L.view = [[p.x, p.z, 3.2, .5], [mix(p.x, q.x, .3), mix(p.z, q.z, .3), max(2, D * .2), .7], [mix(p.x, q.x, .62), mix(p.z, q.z, .62), max(2, D * .24), .8]]; }
  /** behind the frozen picture loading may use the time of the frames */
  _hurry(on) { this.life().hurry = on; const s = window.sched; if (s) { s.standMs = on ? 18 : this.ms0; if (on) s.turnMs = 18; else s.turnMs = 1; } }
  _ahead(s) { const [x, y, z] = lv95ToLocal(s.E, s.N, s.h); this.terrain.eye = { p: new THREE.Vector3(x, y + 30, z), f: new THREE.Vector3(0, 0, -1) }; if (s.kind !== 'epic') this.eye({ E: s.E, N: s.N }); }
  async _play(c, gone = 0) { const t0 = performance.now() - gone; while (performance.now() - t0 < c.dur * 1000 && !this.skip) await this._wait(50); }
  /** the houses as they stand now, around (x, z) */
  _houses(x, z, r = 130) { const T = this.T = []; for (const f of window.buildings?.footprints?.() || []) { const t = f.tris, ox = f.ox - x, oz = f.oz - z; for (let i = 0; i + 5 < t.length; i += 6) { const ax = t[i] + ox, az = t[i + 1] + oz; if (ax > r || ax < -r || az > r || az < -r) continue; const bx = t[i + 2] + ox, bz = t[i + 3] + oz, cx = t[i + 4] + ox, cz = t[i + 5] + oz, d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (abs(d) > .3) T.push(ax + x, az + z, bx + x, bz + z, cx + x, cz + z, d); } } }
  _in(x, z) { const T = this.T, m = .22; if (!T) return this.life().houseAt(x, z); for (let i = 0; i < T.length; i += 7) { const cx = T[i + 4], cz = T[i + 5], u = ((T[i + 3] - cz) * (x - cx) + (cx - T[i + 2]) * (z - cz)) / T[i + 6]; if (u < -m || u > 1 + m) continue; const v = ((cz - T[i + 1]) * (x - cx) + (T[i] - cx) * (z - cz)) / T[i + 6]; if (v > -m && u + v < 1 + m) return true; } return false; }
  // ---------- the view is free: ground, houses, trees
  _free(ax, ay, az, bx, by, bz, wood) {
    const L = this.life(), D = hypot(bx - ax, bz - az), n = max(6, min(40, floor(D / 1.6)));
    for (let i = 0; i <= n; i++) { const t = i / n * .92, x = mix(ax, bx, t), y = mix(ay, by, t), z = mix(az, bz, t), g = L._g(x, z); if (g != null && y < g + (i < 2 ? .7 : .25)) return false; if (D * (1 - t) > 2 && this._in(x, z) && y < (g ?? y) + 9) return false; }
    const dx = (bx - ax) / D, dz = (bz - az) / D; for (const s of L.squares.values()) { if (!s.trees) continue; const q = s.trees; if (ax < s.x0 - 60 || ax > s.x0 + 230 || az < s.z0 - 60 || az > s.z0 + 230) continue; for (let i = 0; i < q.length; i += 4) { const u = (q[i] - ax) * dx + (q[i + 1] - az) * dz; if (u < -3 || u > D - 1) continue; const w = abs((q[i] - ax) * dz - (q[i + 1] - az) * dx); if (w < (wood ? .55 : .7)) return false; if (w < q[i + 3] && !(wood && u > 8)) { const g = L._g(q[i], q[i + 1]) ?? ay, y = mix(ay, by, max(0, u / D)); if (y > g + min(2.2, q[i + 2] * .07) && y < g + q[i + 2]) return false; } } } return true;
  }
  /** a camera for something at (x, y, z), r across; front: where its face looks; back: seen from behind (water) */
  _angle(x, y, z, r, front, o = {}) {
    const L = this.life(), sun = this.sun(), sa = atan2(sun.x, sun.z); let best = null, bs = -1e9; const D0 = o.D || r * 1.55 + 2.4;
    for (let i = 0; i < 40; i++) {
      const a = R() * 2 * PI, D = D0 * (.85 + R() * .4), h = o.h ?? (r > 7 ? 2.5 + R() * 3.5 : .9 + R() * R() * 2.2), px = x + sin(a) * D, pz = z + cos(a) * D, g = L._g(px, pz); if (g == null || this._in(px, pz)) continue; const w = L.coverAt(px, pz) === 2; if (w && !o.water) continue; const py = max(g + (w ? 1.1 : 1.15), y + h); if (py > y + D * .75) continue;
      let sc = cos(a - sa) * .5 + R() * .5; if (front != null) { const c = cos(a - front); sc += o.back ? -abs(c + .6) * 1.6 : c * 1.6 - (c < 0 ? .6 : 0); } for (const d of [6, 12, 25, 45, 80]) { const X = x - sin(a) * d, Z = z - cos(a) * d, q = L._g(X, Z), hs = this._in(X, Z); if (hs && d < 9) sc -= .5; else if (hs) sc += .16; if (q != null) sc -= max(0, q - y - d * .25) * .06; } sc -= max(0, py - y - 4) * .12; if (sc <= bs) continue; if (!this._free(px, py, pz, x, y + min(1, r * .3), z, o.wood)) continue; bs = sc; best = { a, D, px, py, pz };
    } return best;
  }
  _scene(list, used, water) {
    const wet = (S) => /shore|bank|lake/.test(S.d.place), L = this.life(); const kinds = (S) => [...used].filter((u) => L.placeOf(u) === S.d.place).length, order = list.filter((S) => !used.has(S.d.id)).map((S) => [S, (this.count.get(S.d.id) || 0) * 3 + kinds(S) * .8 + R() - S.d.w * .06 - (water && wet(S) ? 9 : 0)]).sort((a, b) => a[1] - b[1]).slice(0, 26);
    for (const [S] of order) {
      const d = S.d, r = d.view || d.r, path = !!S.line; let c = null; this._houses(S.pos[0], S.pos[2]);
      if (path) {
        const v = d.v || 0, dur = v ? min(10, max(6.5, 16 / v)) : 9, A = L.along(S, S.walked || 0), B = L.along(S, (S.walked || 0) + v * dur * .5), C = L.along(S, (S.walked || 0) + v * dur), P = this._angle(B[0], B[1], B[2], r, B[3], { D: max(r * 1.5 + 2, v * dur * .55 + 3) }); if (!P) continue; if (![A, C].every((e) => this._free(P.px, P.py, P.pz, e[0], e[1] + 1, e[2]))) continue; c = { dur, x: B[0], z: B[2], step: () => { const f = this._soft(S.pos, 1.0); this._set(P.px, P.py, P.pz, f[0], f[1], f[2], 34, max(.4, P.D * .1)); } };
      } else { const back = /shore/.test(d.place), P = this._angle(S.x, S.gy, S.z, r, S.yaw + (SIDE[d.id] || 0), { back, water: /bank|lake/.test(d.place), wood: d.place === 'wood' }); if (!P) continue; const w = (R() < .5 ? -1 : 1) * (.05 + R() * .09), push = R() < .4 ? .16 : 0, rise = R() < .3 ? .6 : 0, dur = min(13, 7.5 + r * .3 + R() * 1.5), ty = S.gy + (r > 15 ? r * .25 : min(1.1, .35 + r * .16)); c = { dur, x: S.x, z: S.z, step: (t) => { const f = t / dur - .5, a = P.a + w * f * 2, D = P.D * (1 - push * f), px = S.x + sin(a) * D, pz = S.z + cos(a) * D, g = L._g(px, pz) ?? P.py - 1; this._set(px, max(P.py + rise * f, g + 1), pz, S.x, ty, S.z, 34, max(.4, P.D * .1)); } }; }
      c.check = () => { if (!S.ok || !L.scenes.includes(S)) return false; this._houses(S.pos[0], S.pos[2]); if (this._in(this.p.x, this.p.z) || this._in(S.pos[0], S.pos[2])) return false; return this._free(this.p.x, this.p.y, this.p.z, S.pos[0], S.pos[1] + 1, S.pos[2], d.place === 'wood'); }; return Object.assign(c, { S, id: d.id, kind: d.place, name: d.name, t: 0 });
    } return null;
  }
  _soft(p, up) { const s = this.shot; if (!s) return [p[0], p[1] + up, p[2]]; const f = s.f ||= [p[0], p[1] + up, p[2]]; for (let i = 0; i < 3; i++) f[i] += (p[i] + (i === 1 ? up : 0) - f[i]) * min(1, .12); return f; }
  /** a train or tram passes: the camera stands beside the line ahead of it */
  _vehicle(used) {
    if (used.has('train')) return null; const B = (this.traffic()?.B || []).filter((b) => b[6] > 3 && b[5] > 5); if (!B.length) return null; const L = this.life(), c = this.camera.position;
    for (const b of B.map((e) => [e, hypot(e[0] - c.x, e[2] - c.z)]).sort((p, q) => p[1] - q[1]).slice(0, 8)) { this._houses(b[0][0], b[0][2], 220); const [x, y, z, fx, fz, hl, v] = b[0], go = min(150, v * 5 + 20), tx = x + fx * go, tz = z + fz * go; for (let i = 0; i < 14; i++) { const e = i & 1 ? 1 : -1, off = 13 + R() * 16, px = tx - fz * off * e, pz = tz + fx * off * e, g = L._g(px, pz); if (g == null || this._in(px, pz) || L.coverAt(px, pz) || abs(g - y) > 9) continue; const py = max(g + 1.4, y + 1.2 + R() * 2); if (!this._free(px, py, pz, x, y + 2.5, z) || !this._free(px, py, pz, tx, y + 2, tz)) continue; let last = [x, y, z];
      const T = this; return { id: 'train', kind: 'train', name: hl > 24 || v > 17 ? 'A train goes by' : 'The tram goes by', x: tx, z: tz, dur: 9, t: 0, check: () => T.near1(last, 60), step() { const n = T.near1(last, 45); if (n) last = [n[0], n[1], n[2]]; const f = T._soft(last, 2); T._set(px, py, pz, f[0], f[1], f[2], 42, .6); } }; } }
    return null;
  }
  near1(p, most) { let b = null, d = most; for (const q of this.traffic()?.B || []) { const e = hypot(q[0] - p[0], q[2] - p[2]); if (e < d) { d = e; b = q; } } return b; }
  async _epic(s, x, y, z) {
    const sun = this.sun(), L = this.life(); this._hurry(1); const a0 = atan2(sun.x, sun.z) + (R() - .5) * 1.8, D = 2300 + R() * 2600, w = (R() < .5 ? -1 : 1) * .012; let py = y - 60 + R() * 260; const dur = 11; const step = (t) => { const a = a0 + w * t, px = x + sin(a) * D, pz = z + cos(a) * D; this._set(px, py, pz, x, y - 260, z, 42, 20); };
    this.shot = { id: 'epic', t: 0, step }; step(0); await this._until(() => this.terrain.viewPending === 0, 12000); let top = -1e9; for (let t = 0; t <= dur; t += 1) { const a = a0 + w * t, g = this.terrain.heightAt(x + sin(a) * D, z + cos(a) * D); if (g != null) top = max(top, g); } py = max(py, top + 90); await this._until(() => this.terrain.viewPending === 0, 3000);
    this._hurry(0); this.shot.t = 0; this.shots++; this.log.push({ id: 'epic', at: s.name, E: s.E, N: s.N }); this.skip = false; this._show(1.5); this._say(s.name, s.note); await this._play({ dur });
  }
  /** once a frame instead of the controls */
  step(dt) {
    const c = this.camera, s = this.shot; if (s) { s.t += dt; s.step(s.t); } const L = this.life(), g = (L && c.position.distanceTo(this.p) < 400 ? L._g(this.p.x, this.p.z) : null); if (g != null && this.p.y < g + .8) this.p.y = g + .8;
    c.position.copy(this.p); c.up.set(0, 1, 0); if (this.p.distanceToSquared(this.q) > .01) c.lookAt(this.q); if (c.fov !== this.fov && this.fov) c.fov = this.fov;
  }
}
