// Any aircraft of the hangar (aircraft/index.js) on the flight model, cameras and keys of mirage.js: the numbers come from the
// aircraft's flight data (published values), the propeller thrust from power and speed.
import * as THREE from 'three';
import { Mirage } from './mirage.js?v=c1227e';
import { JETP } from './miragefx.js?v=c1227e';
import { Launch, WINCH } from './winch.js?v=c1227e';
import { U } from './shaders.js?v=c1227e';
import { Surface } from './waterski.js?v=c1227e';
const G = 9.81, rad = Math.PI / 180, _p = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3();

function params(f) {
  const a = f.aero, m = f.use || f.mass.max || f.mass.aerobatic, vS = Math.sqrt(2 * m * G / (1.225 * f.wingArea * a.clMax)), q = 0.5 * 1.225 * (vS * 1.9) ** 2, g = f.limits?.g || [-2, 4.4];
  const vC = f.power?.max || f.thrust?.max ? f.speeds?.cruise || vS * 2.2 : vS * 1.6, inc = Math.min(0.14, 2 * m * G / (1.12 * vC * vC * f.wingArea * a.cla));   // angle at which the wing is set on the fuselage: nose level at cruising speed
  return { m, inc, S: f.wingArea, CLa: a.cla, aStall: a.clMax / a.cla, CD0: a.cd0, k: a.k, CDgear: a.cdGear || 0, CDflaps: a.cdFlaps || 0, CDbrake: a.cdBrake || 0, dCL: Math.max(0, (a.clMaxFlaps || a.clMax) - a.clMax),
    rollMax: a.rollRate * rad, pitchMax: Math.max(a.pitchRate * rad, 0.35), yawMax: 0.22, gMax: g[1], gMin: g[0], vStall: vS, vCruise: Math.min(vS * 2.4, f.speeds?.levelSeaLevel || 1e9), qAuth: q * 0.7, qVane: q, brakeG: f.noBrakes ? 0.2 : 0.35, noBrakes: !!f.noBrakes,   // without brakes only the tail skid slows it down
   
    size: Math.max(f.span, f.length), camera: ((d) => d > 30 ? 30 + (d - 30) * 0.45 : d)(Math.max(f.span, f.length)) / 15, wing: f.span * 0.4, low: 1 };
}

export class Plane extends Mirage {
  constructor(o, entry, variant) { super(o); this.entry = entry; this.variant = variant || entry.variants?.[0]; this.renderer = o.renderer; }

  async load() {
    const ac = this.ac = await this.entry.load({ THREE, renderer: this.renderer, uniforms: { ...U, uJetP: JETP, uJetSh: this.shU }, variant: this.variant });
    this.scene.remove(this.jet); this.jet = ac.group; this.jet.visible = false; this.scene.add(this.jet);
    if (this.variant) await ac.setVariant?.(this.variant);
    const P = this._flight();
    // wheels and the pilot's eye from the model itself (gear down, at rest)
    ac.update({ dt: 0, gearT: 1, thr: 0, V: 0 }); this.jet.position.set(0, 0, 0); this.jet.quaternion.identity(); this.jet.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(this.jet); P.wheels = ac.wheels ?? Math.max(0.4, -b.min.y); P.low = Math.min(1, P.wheels * 0.7);
    // where the front and the rear wheels touch the ground: gives the stance on the ground
    { const x = ac.extras, G = x?.ground, c = x?.cg, a = G?.nose, m = G?.main; if (c && a?.length > 1 && m?.length > 1 && !this.entry.boat) { P.gnd = [a[0] - c[1], a[1] - c[2], m[0] - c[1], m[1] - c[2]]; P.pitch0 = Math.atan2(m[0] - a[0], m[1] - a[1]); } }
    this.head = ac.nodes?.headF || ac.nodes?.headL || ac.nodes?.head || null;
    P.eye = ac.eye || (this.head ? new THREE.Box3().setFromObject(this.head).getCenter(new THREE.Vector3()).add(_p.set(0, 0.08, 0.06)).toArray() : [0, 0.9, -b.max.z * 0.2]);
    ac.update({ dt: 0, gearT: 0 });
    this.gearFix = ac.flight.fixedGear || ac.flight.gearTime === 0; this.gear = !!this.gearFix; this.gearT = this.gear ? 1 : 0;
    this.meshes = []; this.jet.traverse((o) => { if (o.isMesh) this.meshes.push([o, o.frustumCulled]); }); this.ready = true;
  }
  // flight data of the variant in use (the PC-6 comes with a turbine or a piston engine)
  _flight() {
    const f = this._f0 = this.ac.flight, F = this.F = { ...f }; if (!(F.power?.max > 0)) F.power = null; if (!(F.thrust?.max > 0)) F.thrust = null;   // gliders carry zeros
    const o = this.AC, P = params(f); if (o?.eye) { P.wheels = o.wheels; P.low = o.low; P.eye = o.eye; P.gnd = o.gnd; P.pitch0 = o.pitch0; } this._s0 = this.ac.sound; this.soar = !F.power && !F.thrust; return (this.AC = P);
  }
  dispose() { this.exit(); this.surf?.drop(); this.blast?.dispose(); this.scene.remove(this.jet); this.ac?.dispose?.(); this.hud.root.remove(); this.lt.root.remove(); this.touchEl?.remove(); const c = this.actx; this.actx = null; c?.close().catch(() => {}); }

  // floats and skis (waterski.js)
  _wheelH(p) { const S = this.ac?.surface && (this.surf ||= new Surface(this)); return S?.height(p, Math.hypot(this.vel.x, this.vel.z)) ?? super._wheelH(p); }
  _touch(dt, g) { const S = this.ac.surface && (this.surf ||= new Surface(this)); if (S && this.agl < 8) S.look = Math.min(S.look, .03); return S?.touch(dt, g) ?? super._touch(dt, g); }
  step(dt) { if (this.ac?.surface && this.ready && !this.show) (this.surf ||= new Surface(this)).probe(dt); super.step(dt); }

  // propeller: power * efficiency / speed, limited at low speed by what the disc can move (momentum theory); jets by thrust
  _thrust(rho, mach, V) {
    const f = this.F, s = rho / 1.225, t = this.thr;
    if (f.thrust) return f.thrust.max * t * Math.pow(s, 0.75) * (1 - 0.35 * Math.min(mach, 0.8));
    if (!f.power) return 0;
    const turbo = /turboprop|PT6|PW1|Walter|Astazou|Garrett|TPE/i.test(f.engine || ''), P = (f.power.max || f.power) * t * (turbo ? Math.min(1, 1.25 * Math.pow(s, 0.8)) : Math.pow(s, 1.1)), D = f.prop?.diameter || 2.2, n = f.props || f.prop?.count || 1;
    return Math.min(P * (f.prop?.efficiency || 0.8) / Math.max(V, 5), n * 0.72 * Math.cbrt((P / n) ** 2 * 2 * rho * Math.PI * D * D / 4));
  }
  _physics(dt, inp) {
    if (this.tow?.physics(dt, inp)) return;
    if (this.soar) { this._wt = (this._wt || 0) + dt; if (this._wt > 0.2) { this._wt = 0; this.lift = this._air(); } this.wind.y += ((this.lift || 0) - this.wind.y) * Math.min(1, dt * 1.5); }
    super._physics(dt, inp);
  }

  // gliders: rising air. One thermal in every square of 1.1 km (place, width and strength from the square's number, the same on every
  // flight), up to 3,900 m, plus the wind up sunny slopes and gently rising air everywhere; the display points to the nearest thermal
  _air() {
    const C = 1100, R = (a, b, n) => { const v = Math.sin(a * 127.1 + b * 311.7 + n * 74.7) * 43758.5453; return v - Math.floor(v); }, { x, y, z } = this.pos, cx = Math.floor(x / C), cz = Math.floor(z / C); let w = 0, best = null;
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const tx = (i + 0.2 + 0.6 * R(i, j, 1)) * C, tz = (j + 0.2 + 0.6 * R(i, j, 2)) * C, r = 300 + 120 * R(i, j, 3), d = Math.hypot(x - tx, z - tz); w += (3.8 + 2.4 * R(i, j, 4)) * Math.exp(-((d / r) ** 4));   // flat in the middle: easy to circle in
      if (!best || d < best.d) best = { d, r, x: tx, z: tz };
    }
    const top = 1 - Math.min(1, Math.max(0, (y - 3500) / 400)), low = Math.min(1, 0.35 + Math.max(0, this.agl) / 150), e = 60, h = (a, b) => this.terrain.heightAt(a, b) ?? this.ground ?? 0;
    const sx = (h(x + e, z) - h(x - e, z)) / (2 * e), sz = (h(x, z + e) - h(x, z - e)) / (2 * e), s = U.uSunDir.value, slope = Math.max(0, Math.min(3, -(sx * s.x + sz * s.z) * 6)) * Math.exp(-Math.max(0, this.agl) / 400);
    this.therm = best; return (w * low + slope + 0.35) * top;
  }
  _hudUpdate() {
    super._hudUpdate(); if (!this.soar) return; const h = this.hud, t = this.therm; if (!this.varEl) { this.varEl = document.createElement('div'); this.varEl.className = 'mh-row'; h.thr.parentElement.after(this.varEl); h.thr.parentElement.style.display = 'none'; }
    const w = this.tow?.text(matchMedia('(pointer: coarse)').matches); if (w) { const s = `<b${this.tow.state === 'wait' ? ' style="font-size:30px;color:#ffd27a"' : ''}>${w[0]}</b>&nbsp;<small${this.tow.state === 'wait' ? ' style="font-size:16px;opacity:1"' : ''}>${w[1]}</small>`; if (this._vs !== s) this.varEl.innerHTML = this._vs = s; return; }
    const v = this.vel.y, k = `${v >= 0 ? '\u25b2 +' : '\u25bc \u2212'}${Math.abs(v).toFixed(1)} m/s`; let to = '';
    if (t && this.pos.y > 3700) to = 'top of the thermals'; else if (t && t.d < t.r) to = 'in rising air: circle here'; else if (t) { _f.set(0, 0, -1).applyQuaternion(this.q); const a = Math.atan2(_f.x * (t.z - this.pos.z) - _f.z * (t.x - this.pos.x), _f.x * (t.x - this.pos.x) + _f.z * (t.z - this.pos.z)) / rad; to = `rising air ${Math.round(t.d / 50) * 50} m ${Math.abs(a) < 15 ? 'ahead' : Math.abs(a) > 150 ? 'behind' : a > 0 ? 'to the right' : 'to the left'}`; }
    const s = `<b style="color:${v >= 0 ? '#8fe08a' : 'inherit'}">${k}</b><small>${to}</small>`; if (this._vs !== s) this.varEl.innerHTML = this._vs = s;
  }

  jetProj(cam) {
    super.jetProj(cam); const inside = this.view === 1 && !this.crash; if (inside !== this._in) { this._in = inside; for (const [o, c] of this.meshes) o.frustumCulled = inside ? false : c; }   // the cockpit is nearer than the camera's own near plane
    if (this.head) this.head.visible = !inside;
  }
  selfShadow(r) { if (this.ready && this.jet.visible && this.camera.position.distanceToSquared(this.jet.position) < 90000) this.ac.selfShadow?.(r, this.camera); }

  _anim(dt) {
    const f = this.F, T = f.gearTime || 4; if (this.gearFix) this.gear = true;
    this.gearT = Math.max(0, Math.min(1, this.gearT + (this.gear ? dt : -dt) / T)); this._jetShade(dt); if (!this.paused) this.tow?.frame(dt);
    const i = this.paused || this.crash ? { pitch: 0, roll: 0, yaw: 0 } : this.inp || { pitch: 0, roll: 0, yaw: 0 }, V = this.vel.length();
    this.bump = (this.bump || 0) * Math.exp(-dt * 4);
    const sf = this.surf || this.ac.surface ? (this.surf ||= new Surface(this)).frame(this.paused ? 0 : dt, V, this.ground ?? 0, !!this.wow && !this.show && !this.crash) : null;
    this.ac.update({ dt: this.paused ? 0 : dt, pitch: i.pitch, roll: i.roll, yaw: i.yaw, thr: this.thr, gearT: this.gearT, flaps: this.flaps, V, alpha: this.alpha, g: this.paused ? 1 : this.gLoad, camPos: this.camera.position, brake: this.brake, inside: this.view === 1 && !this.crash, wow: this.wow ? 1 : 0, ...sf, yaw: i.yaw, ...this.extra });   // 1 = legs as they are with the whole weight on them
    this._sound(dt, V);
  }

  // ---------- sound ----------
  enter(from) {
    super.enter(from); for (const o of document.querySelectorAll('.mh-ab')) if (this.hud.root.contains(o) || this.touchEl?.contains(o)) o.style.display = 'none';   // no afterburner here
    { const g = this.touchEl?.querySelector('[data-k="g"]'); if (g) g.style.display = this.gearFix ? 'none' : ''; const k = this.hud?.root?.querySelector('.mh-g'); if (k) k.style.display = this.gearFix ? 'none' : ''; }   // nothing to retract
    if (this.ac.sound && !this.actx) { const C = window.AudioContext || window.webkitAudioContext; if (C) { this.actx = new C(); this.vol = this.actx.createGain(); const k = this.actx.createDynamicsCompressor(); k.threshold.value = -14; k.ratio.value = 4; this.vol.connect(k).connect(this.actx.destination); this.ac.sound.start(this.actx, this.vol)?.catch?.((e) => console.warn('[sound]', e)); } }
    this.actx?.resume().catch(() => {});
  }
  /** gliders: does this field launch them with a winch? */
  winchOn(id) { return this.soar && WINCH.has(id); }
  respawn(st) { const h = !st && this.home; this.tow?.dispose(); this.tow = null; super.respawn(st); if (h?.winch) this.tow = new Launch(this, h.winch); }
  exit() { this.tow?.dispose(); this.tow = null; super.exit(); this.actx?.suspend().catch(() => {}); }
  _sound(dt, V) {
    if (this.ac.flight !== this._f0 || this.ac.sound !== this._s0) { this._flight(); if (this.actx) { this.ac.sound?.stop(); this.ac.sound?.start(this.actx, this.vol)?.catch?.(() => {}); } }   // another engine came with the paint
    const s = this.ac.sound; if (!s || !this.actx || this.actx.state !== 'running') return;   /* sound blocked by the browser: its orders would pile up in a clock that stands still */ const c = this.camera.position, d = _d.copy(c).sub(this.pos), dist = Math.max(1, d.length()); d.divideScalar(dist);
    const cl = dt > 0 ? Math.max(-250, Math.min(250, ((this._dist ?? dist) - dist) / dt)) : 0; this._dist = dist; this._cl = (this._cl || 0) * 0.9 + 0.1 * cl;
    this.vol.gain.setTargetAtTime(this.muted || this.paused || this.crash ? 0 : 0.9, this.actx.currentTime, 0.06);
    s.update({ dt, thr: this.thr, V, dist, closing: this._cl, front: d.dot(_f.set(0, 0, -1).applyQuaternion(this.q)), inside: this.view === 1, rpm: this.ac.propRpm ?? (this.F.prop?.rpm || 2000) * (this.wow && this.thr < 0.05 ? 0.6 : 1), gearT: this.gearT, brake: this.brake, ...this.extra });
  }
  _key(k) { if (k === 'm') this.muted = !this.muted; else super._key(k); }
  nextPaint() { const v = this.entry.variants || []; if (v.length < 2) return; this.variant = v[(v.indexOf(this.variant) + 1) % v.length]; this.ac.setVariant(this.variant); }
  setLivery() {}
  async setCinema(on) { if (on) return; return super.setCinema(false); }
}
