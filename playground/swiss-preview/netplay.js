// Playing together: a username before the start screen, everybody's aircraft in the same sky, and a chat. Like playground/drive.html it
// uses the realtime channels of the site's Supabase project (public key). Positions and chat are only passed on, never stored; the username
// the time of joining and the time played go into the table swiss_visits, which visitors can add to but not read (README.md, "Swiss flight: visits").
// Everything received is checked and clamped; names and messages are only ever drawn as text.
import * as THREE from 'three';
import { U } from './shaders.js?v=c1225j';
const URL_ = 'https://wemzarbrguakuubrvnup.supabase.co', KEY = 'sb_publishable_4SEdchJwygPY8b-BCyJxjw_eatXLJ68', LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js', SRI = 'sha384-rwykjmWNwVxboyFmvK9OXN0wj9hnMHA2aAHtits54DuACyCq0M2PrSNxhRb+hvXT';
const DEV = !/(^|\.)github\.io$/.test(location.hostname) || new URLSearchParams(location.search).has('dev');   // tests: an own channel, no entry in the list of visits
const NEAR = 5000, FAR = 6500, MODELS = 5, MAXP = 40, _v = new THREE.Vector3(), _q = new THREE.Quaternion();
const strip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, n), cleanName = (v) => strip(v, 20);
const num = (v, lim) => typeof v === 'number' && isFinite(v) && Math.abs(v) <= lim, vec = (a, n, lim) => Array.isArray(a) && a.length === n && a.every((v) => num(v, lim)), r = (v, k) => Math.round(v * k) / k;
const CSS = `
#join{position:absolute;inset:0;z-index:3;display:flex;align-items:flex-end;pointer-events:auto;color:#fff;font-family:"Public Sans",system-ui,sans-serif}#join[hidden]{display:none}#hangar.joining .load>div{visibility:hidden}
#join form{width:min(640px,100%);padding:clamp(18px,5vw,64px);box-sizing:border-box}#join h2{font:600 clamp(32px,5vw,60px)/1.05 Newsreader,Georgia,serif;margin:0 0 12px;color:#fff}#join p{margin:0 0 18px;font-size:16px;line-height:1.5;color:#e3e8e9;max-width:52ch}
#join .in{display:flex;gap:10px}#join input{flex:1 1 auto;min-width:0;font:600 18px "Public Sans",system-ui,sans-serif;color:#12181b;background:#fff;border:0;border-radius:6px;padding:0 16px;height:52px}#join input:focus-visible{outline:3px solid #ff9d94;outline-offset:2px}
#hangar #join button{background:#d52b1e;color:#fff;font-size:18px;font-weight:600;padding:0 26px;height:52px;flex:none}#hangar #join button:hover{background:#e23a2c}
#swChat{position:fixed;z-index:16;left:16px;bottom:16px;width:min(320px,60vw);pointer-events:none;color:#fff;font:14px/1.4 "Public Sans",system-ui,sans-serif;display:none}body.mir-on:not(.hangar-on) #swChat.on{display:block}body.shot #swChat{display:none!important}
#swChat ul{list-style:none;margin:0 0 6px;padding:0;display:flex;flex-direction:column;gap:3px;align-items:flex-start}#swChat li{max-width:100%;box-sizing:border-box;padding:4px 9px;border-radius:7px;background:rgba(12,14,16,.62);overflow-wrap:anywhere;transition:opacity .8s}#swChat li b{color:#ffc46b;font-weight:600;margin-right:6px}#swChat li.sys{color:#d3dadb}#swChat li.old{opacity:0}#swChat:focus-within li.old{opacity:1}
#swChat .who{margin:0 0 6px;font-size:12.5px;text-shadow:0 1px 3px rgba(0,0,0,.85)}#swChat input{pointer-events:auto;width:100%;box-sizing:border-box;height:36px;font:14px "Public Sans",system-ui,sans-serif;color:#fff;background:rgba(12,14,16,.62);border:1px solid rgba(255,255,255,.28);border-radius:7px;padding:0 11px}#swChat input::placeholder{color:rgba(255,255,255,.78)}#swChat input:focus{outline:2px solid #fff;outline-offset:0;background:rgba(12,14,16,.85)}
/* quiet: nobody wrote for a while, only a faint line stays */
#swChat .who,#swChat input{transition:opacity .8s,background-color .8s,border-color .8s}#swChat:not(.live):not(:focus-within) .who{opacity:0}#swChat:not(.live):not(:focus-within) input{background:transparent;border-color:transparent;text-shadow:0 1px 3px rgba(0,0,0,.8)}#swChat:not(.live):not(:focus-within) input::placeholder{color:rgba(255,255,255,.6)}
@media (pointer:coarse){#swChat{left:12px;bottom:auto;top:112px;width:min(240px,52vw)}#swChat input{font-size:16px}#swChat li{font-size:13px}#mirHud.keys .mh-help{display:none}}
@media (pointer:coarse) and (max-width:560px){#swChat{top:164px}}
#swTags{position:fixed;inset:0;z-index:13;pointer-events:none;overflow:hidden}body.hangar-on #swTags,body.shot #swTags{display:none}#swTags div{position:absolute;left:0;top:0;white-space:nowrap;padding:3px 9px;border-radius:6px;background:rgba(12,14,16,.6);color:#fff;font:600 13px "Public Sans",system-ui,sans-serif;will-change:transform}#swTags span{font-weight:400;margin-left:6px;color:#d3dadb;font-variant-numeric:tabular-nums}`;

export class NetPlay {
  /** me(): the aircraft being flown (mirage.js / plane.js / boat.js) or null; list: HANGAR */
  constructor({ scene, camera, renderer, list, me }) {
    Object.assign(this, { scene, camera, renderer, list, me }); this.id = Math.random().toString(36).slice(2, 12); this.peers = new Map(); this.here = new Map(); this.name = ''; this.online = false; this.joined = false; this.sendT = 9; this.uiT = 0; this.pr = { value: new THREE.Matrix4() };
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
    this.tags = document.createElement('div'); this.tags.id = 'swTags'; this.tags.setAttribute('aria-hidden', 'true');
    const c = this.box = document.createElement('div'); c.id = 'swChat'; c.innerHTML = '<ul aria-live="polite"></ul><p class="who"></p><form autocomplete="off"><input maxlength="140" enterkeyhint="send" spellcheck="false" aria-label="Chat message"></form>'; document.body.append(this.tags, c);
    this.log = c.querySelector('ul'); this.whoEl = c.querySelector('.who'); const i = this.input = c.querySelector('input'); i.placeholder = matchMedia('(pointer: coarse)').matches ? 'Tap to chat' : 'Press Enter to chat';
    c.querySelector('form').onsubmit = (e) => { e.preventDefault(); const t = strip(i.value, 140), now = performance.now(); if (t && now - (this.said || -1e9) < 700) return; if (t) { this.said = now; if (this._send('chat', { id: this.id, n: this.name, m: t })) this.say(this.name, t); else this.say(null, 'No connection: the message was not sent'); } i.value = ''; i.blur(); };
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { i.value = ''; i.blur(); } }); i.onfocus = () => { this.me()?.keys.clear(); c.classList.add('open'); }; i.onblur = () => c.classList.remove('open');
    addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.repeat || /^(INPUT|TEXTAREA|BUTTON|A|SELECT)$/.test(e.target.tagName) || !this.me() || this.me().menu || !c.classList.contains('on')) return; e.preventDefault(); i.focus(); });
  }

  /** the username, asked on top of the loading screen; resolves when the player goes on */
  ask(root) {
    if (this.joined) return Promise.resolve(); let old = ''; try { old = cleanName(localStorage.getItem('swiss.name')); } catch {}
    const d = document.createElement('div'); d.id = 'join'; d.innerHTML = '<form autocomplete="off"><h2>Choose a username</h2><p>Other players see it above your aircraft and in the chat. Your username, the time you join and how long you play are saved, so the maker of this game can see how many people play. Please don’t use your full real name.</p><div class="in"><input maxlength="20" required aria-label="Username" placeholder="Username" spellcheck="false" enterkeyhint="go"><button>Continue</button></div></form>';
    root.append(d); root.classList.add('joining'); const i = d.querySelector('input'); i.value = old; if (!matchMedia('(pointer: coarse)').matches) { i.focus(); i.select(); }
    return new Promise((ok) => { d.querySelector('form').onsubmit = (e) => { e.preventDefault(); const n = cleanName(i.value); if (!n) { i.value = ''; i.focus(); return; } i.blur(); this.join(n); root.classList.remove('joining'); d.remove(); ok(); }; });
  }
  join(name) {
    this.name = name; this.joined = true; try { localStorage.setItem('swiss.name', name); } catch {}
    if (!DEV) this._visit(name);
    this._connect().catch((e) => console.info('playing alone:', e?.message || e));
  }
  // the list of visits: name and time on joining, then every minute (and on leaving) how long the game has been in view
  _visit(name) {
    const visit = crypto.randomUUID(), post = (path, body) => fetch(`${URL_}/rest/v1/${path}`, { method: 'POST', keepalive: true, headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(body) }).then((a) => { if (!a.ok) console.info('visit not saved', a.status); }).catch(() => {});
    let sec = 0, told = 0, last = performance.now(); const count = () => { const n = performance.now(); if (!document.hidden) sec += Math.min(3, (n - last) / 1000); last = n; }, tell = () => { count(); if (sec - told >= 2) { told = sec; post('rpc/swiss_played', { v: visit, s: Math.round(sec) }); } };
    post('swiss_visits', { name, visit }); setInterval(() => { count(); if (sec - told >= 60) tell(); }, 1000); addEventListener('pagehide', tell); document.addEventListener('visibilitychange', () => { if (document.hidden) { sec += Math.min(3, (performance.now() - last) / 1000); last = performance.now(); tell(); } else last = performance.now(); });
  }
  async _connect() {
    if (!window.supabase?.createClient) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = LIB; s.integrity = SRI; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => no(new Error('no connection')); document.head.append(s); });
    const cl = window.supabase.createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false }, realtime: { params: { eventsPerSecond: 8 } } }), ch = this.ch = cl.channel(DEV ? 'swiss-dev' : 'swiss-world', { config: { broadcast: { self: false }, presence: { key: this.id } } });
    ch.on('broadcast', { event: 'fly' }, (m) => this._fly(m?.payload)); ch.on('broadcast', { event: 'chat' }, (m) => this._chat(m?.payload)); ch.on('presence', { event: 'sync' }, () => this._sync());
    ch.subscribe((s) => { this.online = s === 'SUBSCRIBED'; this.box.classList.toggle('on', this.online); if (this.online) { this.state = null; this._state(); } this._who(); });
  }
  _send(event, payload) { if (!this.online) return false; this.ch.send({ type: 'broadcast', event, payload })?.catch?.(() => {}); return true; }
  _state() { const m = this.me(), a = m ? m.entry?.id || 'mirage' : ''; if (!this.online || this.state === a) return; this.state = a; this.sendT = 9; this.ch.track({ n: this.name, a }).catch(() => {}); }

  _sync() {
    const st = this.ch.presenceState(), here = new Map(); for (const k in st) { const m = st[k]?.[st[k].length - 1]; if (k !== this.id && k.length <= 16 && m && here.size < MAXP) here.set(k, { n: cleanName(m.n) || 'Pilot', a: this.list.find((e) => e.id === m.a) || null }); }
    if (this.synced) { for (const [k, h] of here) if (!this.here.has(k)) this.say(null, `${h.n} joined`); for (const [k, h] of this.here) if (!here.has(k)) this.say(null, `${h.n} left`); }
    this.synced = true; this.here = here; for (const [k, p] of this.peers) if (!here.get(k)?.a) this._drop(p); this._who();
  }
  _chat(m) { if (!m || typeof m.id !== 'string' || m.id === this.id || !this.here.has(m.id)) return; const h = this.here.get(m.id), t = strip(m.m, 140), now = performance.now(); if (!t || now - (this._ct?.[m.id] || -1e9) < 400) return; (this._ct ||= {})[m.id] = now; this.say(h.n, t); }
  say(name, text) { const li = document.createElement('li'); if (name == null) { li.className = 'sys'; li.textContent = text; } else { const b = document.createElement('b'); b.textContent = name; li.append(b, text); } this.log.append(li); while (this.log.children.length > 7) this.log.firstChild.remove(); setTimeout(() => li.classList.add('old'), 20000); this.box.classList.add('live'); clearTimeout(this._quiet); this._quiet = setTimeout(() => this.box.classList.remove('live'), 20000); }
  _who() {
    const all = [...this.here].map(([k, h]) => { const p = this.peers.get(k); return h.n + (p && this.me() ? ` (${dist(p.d)})` : h.a ? '' : ' (in the menu)'); }), t = !this.online ? '' : all.length ? `Online with you: ${all.slice(0, 6).join(', ')}${all.length > 6 ? ` and ${all.length - 6} more` : ''}` : 'Nobody else is online right now';
    if (this.whoEl.textContent !== t) this.whoEl.textContent = t; const w = document.querySelector('#hangar .who'); if (w && w.textContent !== t) w.textContent = t;
  }

  _fly(m) {
    if (!m || typeof m.id !== 'string' || m.id === this.id || !this.here.has(m.id)) return; const e = this.list.find((a) => a.id === m.a); if (!e || !vec(m.p, 3, 1e6) || !vec(m.q, 4, 1.01) || !vec(m.s, 3, 1200) || Math.hypot(...m.q) < 0.5) return;
    let p = this.peers.get(m.id); if (p && p.e !== e) { this._drop(p); p = null; }
    if (!p) { const tag = document.createElement('div'), b = document.createElement('span'); tag.append(document.createTextNode(''), b); tag.hidden = true; this.tags.append(tag); p = { id: m.id, e, tag, pos: new THREE.Vector3(...m.p), q: new THREE.Quaternion(...m.q).normalize(), to: new THREE.Vector3(), tq: new THREE.Quaternion(), vel: new THREE.Vector3(), d: 1e9 }; this.peers.set(m.id, p); }
    const c = (v, a, b) => (num(v, 1e3) ? Math.min(b, Math.max(a, v)) : 0); p.to.fromArray(m.p); p.tq.fromArray(m.q).normalize(); p.vel.fromArray(m.s); p.at = performance.now(); p.v = c(m.v, 0, 9) | 0; p.thr = c(m.t, 0, 1); p.ab = !!m.b; p.gear = c(m.g, 0, 1); p.flaps = c(m.f, 0, 1); p.inp = vec(m.i, 3, 1.01) ? m.i : [0, 0, 0]; p.water = num(m.w, 1e4) ? m.w : null; p.gone = !!m.x;
  }
  _drop(p) { this._unload(p); p.tag.remove(); this.peers.delete(p.id); }
  _unload(p) { p.job = (p.job || 0) + 1; if (!p.ac) return; this.scene.remove(p.ac.group); p.ac.dispose?.(); p.ac = null; }
  // the other aircraft's model: one at a time, shaders compiled before it is seen
  async _load(p) {
    this.busy = true; const job = p.job = (p.job || 0) + 1, V = p.e.variants, uni = { ...U, uJetP: this.pr, uJetSh: { value: 1 } }; p.pv = p.v; let ac = null;
    try {
      const variant = V?.[Math.min(p.v, V.length - 1)]; if (p.e.id === 'mirage') { const m = await import('./aircraft/mirage3rs.js?v=c1225j'); ac = await m.load({ uniforms: uni, variant: m.VARIANTS[p.v ? 1 : 0] }); p.vs = m.VARIANTS; } else { ac = await p.e.load({ THREE, renderer: this.renderer, uniforms: uni, variant }); await ac.setVariant?.(variant); p.vs = V; }
      ac.group.position.copy(p.pos); await this.renderer.compileAsync(ac.group, this.camera, this.scene).catch(() => {});
      if (p.job === job && this.peers.get(p.id) === p) { p.ac = ac; this.scene.add(ac.group); } else ac.dispose?.();
    } catch (e) { console.info('other aircraft', p.e.id, e?.message || e); p.bad = true; ac?.dispose?.(); }
    this.busy = false;
  }

  /** every frame, once the camera stands */
  tick(dt) {
    if (!this.joined) return; const me = this.me(), cam = this.camera, now = performance.now(); cam.updateMatrixWorld(); this.pr.value.copy(cam.projectionMatrix); this._state();
    const near = [], show = !document.body.classList.contains('hangar-on'); let close = 1e9, best = null;
    for (const p of [...this.peers.values()]) {
      const age = (now - p.at) / 1000; if (age > 15) { this._drop(p); continue; }
      _v.copy(p.to).addScaledVector(p.vel, Math.min(age, 3)); p.pos.addScaledVector(p.vel, age < 3 ? dt : 0); const err = p.pos.distanceTo(_v); if (err > 400) { p.pos.copy(_v); p.q.copy(p.tq); } else p.pos.lerp(_v, 1 - Math.exp(-dt * 3.5)); p.q.slerp(p.tq, 1 - Math.exp(-dt * 6));
      p.d = p.pos.distanceTo(cam.position); close = Math.min(close, p.d); near.push(p);
      if (p.ac) { const g = p.ac.group; g.visible = show && !p.gone; g.position.copy(p.pos); g.quaternion.copy(p.q); if (g.visible) { if (p.pv !== p.v) { p.pv = p.v; p.ac.setVariant?.(p.vs?.[Math.min(p.v, (p.vs?.length || 1) - 1)]); } p.ac.update({ dt, pitch: p.inp[0], roll: p.inp[1], yaw: p.inp[2], thr: p.thr, ab: p.ab, gearT: p.gear, flaps: p.flaps, V: p.vel.length(), alpha: 0.03, g: 1, camPos: cam.position, brake: 0, wow: 0, waterY: p.water }); if (p.d < 150 && (!best || p.d < best.d)) best = p; } }
      this._tag(p, show && !p.gone);
    }
    best?.ac.selfShadow?.(this.renderer, cam);
    near.sort((a, b) => a.d - b.d); near.forEach((p, i) => { if (p.ac && (p.d > FAR || i >= MODELS + 1)) this._unload(p); }); if (!this.busy && show) { const p = near.slice(0, MODELS).find((q) => !q.ac && !q.bad && q.d < NEAR); if (p) this._load(p); }
    this.uiT += dt; if (this.uiT > 1) { this.uiT = 0; this._who(); }
    // my own aircraft: four times a second with company nearby, now and then otherwise, nothing while alone
    this.sendT += dt; if (!me || !this.online || !this.here.size || this.sendT < (close < 12000 ? 0.25 : 1.5)) return; this.sendT = 0; const V = me.entry?.variants, i = me.inp || {}, still = me.paused || me.crash;
    this._send('fly', { id: this.id, a: me.entry?.id || 'mirage', v: V ? Math.max(0, V.indexOf(me.variant)) : me.livery === 'light' ? 1 : 0, p: me.pos.toArray().map((v) => r(v, 100)), q: me.q.toArray().map((v) => r(v, 1e4)), s: still ? [0, 0, 0] : me.vel.toArray().map((v) => r(v, 10)), t: r(me.thr || 0, 100), b: me.ab ? 1 : 0, g: r(me.gearT || 0, 100), f: r(me.flaps || 0, 100), i: [i.pitch, i.roll, i.yaw].map((v) => r(v || 0, 100)), w: me.entry?.kind === 'boat' ? r(me.level, 100) : undefined, x: me.crash ? 1 : 0 });
  }
  _tag(p, on) {
    const c = this.camera; _v.copy(p.pos); const d2 = (_v.x - c.position.x) ** 2 + (_v.z - c.position.z) ** 2; _v.y += -d2 / 12742000 + Math.max(3, (p.e.flight?.span || 9) * 0.3); _v.applyMatrix4(c.matrixWorldInverse); const front = _v.z < -1; _v.applyMatrix4(c.projectionMatrix);
    const ok = on && front && p.d < 60000 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05; p.tag.hidden = !ok; if (!ok) return; const n = this.here.get(p.id)?.n || 'Pilot'; if (p.tn !== n) p.tag.firstChild.data = p.tn = n; const t = dist(p.d); if (p.tt !== t) p.tag.lastChild.textContent = p.tt = t;
    p.tag.style.transform = `translate(${((_v.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - _v.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-130%)`;
  }
}
const dist = (d) => (d < 950 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(d < 9950 ? 1 : 0)} km`);
