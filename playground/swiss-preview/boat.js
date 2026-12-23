// Boats of the hangar (the Zisch 74): the cameras, keys and sound of plane.js, but moving on a lake. The way the hull sits and its
// resistance come from the boat's own data (flight.boat); what is not published there is marked as an estimate.
import * as THREE from 'three';
import { Plane } from './plane.js?v=c1224m';
const G = 9.81, rad = Math.PI / 180, clamp = THREE.MathUtils.clamp, _e = new THREE.Euler(), _lv = {}, SHOWV = 14;
export class Boat extends Plane {
  _flight() {
    const f = this._f0 = this.ac.flight, L = Math.max(f.span, f.length); this.F = { ...f, prop: null, prop0: f.prop }; this._s0 = this.ac.sound; this.soar = false;
    return (this.AC = { m: f.use, inc: 0, wheels: -f.boat.waterRest, low: 0.5, eye: this.ac.eye || [0, 0.8, 0], size: L, camera: 0.62, wing: 1, vStall: 0.1, vCruise: 12, aStall: 9, dCL: 0, gMax: 3, gMin: -1, brakeG: 0 });
  }
  respawn(st) { super.respawn(st); st ||= this.home; this._h = _e.setFromQuaternion(this.q, 'YXZ').y; this.helm = 0; this.spd = st?.v || 0; this.wash = 0; this.thr = 0; this.level = this.groundAt(this.pos.x, this.pos.z) ?? this.pos.y; if (!this.show) this._sit(0); }
  /** ground above the lake: the shore (coarse tiles lie up to 11 m too high on the water, so they hardly count) */
  _dry(x, z) { const g = this.terrain.heightAt(x, z, _lv); return g != null && g - (this.spot.water ?? this.level) > (_lv.z >= 15 ? 1.2 : 30); }
  _input(dt) {
    const K = this.keys, has = (...a) => a.some((k) => K.has(k)), t = this.touch?.on ? this.touch : null;
    const up = has('w', 'arrowup', 'shift', 'r', '+', '=') || (t && t.y < -0.4), down = has('s', 'arrowdown', 'control', 'f', '-') || (t && t.y > 0.4);
    if (up) this.thr = Math.min(1, this.thr + 0.8 * dt); if (down) this.thr = Math.max(0, this.thr - 1.2 * dt); this.brake = has('x') || (down && this.thr === 0) ? 1 : 0; if (this.brake) this.thr = Math.max(0, this.thr - 2 * dt);
    return { pitch: 0, roll: clamp((has('d', 'arrowright', 'e') ? 1 : 0) - (has('a', 'arrowleft', 'q') ? 1 : 0) + (t ? t.x : 0), -1, 1), yaw: 0 };
  }
  _drive(dt, inp) {
    const f = this.F, B = f.boat, top = f.speeds.max, m = f.use, V = Math.abs(this.spd);
    this.helm += (inp.roll - this.helm) * (1 - Math.exp(-dt / 0.28));
    // resistance: the hump while it climbs onto the foils, then rising until power and resistance meet at the published top speed
    const push = f.power.max * f.prop0.efficiency / m / top, hump = Math.exp(-(((V - 8.2) / 3.4) ** 2)) * B.drag.hump, res = 0.04 * V + G * hump * 0.6 + Math.max(0, push - 0.04 * top) * (V / top) ** 2;
    const pull = Math.min(4.6, f.power.max * f.prop0.efficiency / m / Math.max(V, 4)) * this.thr - (this.brake ? (this.spd > 0 ? 3.2 : 1.4) : 0);
    this.spd += (pull - Math.sign(this.spd) * res) * dt; if (!this.thr && !this.brake && V < 0.02) this.spd = 0; this.spd = Math.max(-2.5, this.spd);
    // turning: the published-size circle at speed, the drive swings the stern when slow; it slides a little outwards
    const w = this.helm * Math.min(V / 9, 8 / Math.max(V, 1)) * Math.sign(this.spd || 1); this.head_ -= w * dt; this.wash += (w * V * 0.05 - this.wash) * (1 - Math.exp(-dt / 0.5));
    const s = Math.sin(this.head_), c = Math.cos(this.head_), vx = -s * this.spd - c * this.wash, vz = -c * this.spd + s * this.wash, bow = 3.6 * Math.sign(this.spd || 1), x = this.pos.x + vx * dt, z = this.pos.z + vz * dt;
    if (this._dry(x - s * bow, z - c * bow) || this._dry(x, z)) { if (!this._dry(this.pos.x + s * bow * 0.5, this.pos.z + c * bow * 0.5)) { this.pos.x += s * bow * 0.02; this.pos.z += c * bow * 0.02; } this.spd *= -0.2; this.wash = 0; this.thr = 0; }   // the shore: it stops and floats back
    else { this.pos.x = x; this.pos.z = z; }
    this.vel.set(vx, 0, vz);
  }
  _sit(dt) {
    const V = Math.abs(this.spd), r = this.F.boat.ride(V), t = this.simT || 0, p = this.pos, k = 1 - 0.55 * r.lift;
    const a = Math.sin(t * 1.7 + p.x * 0.11) * 0.6 + Math.sin(t * 2.9 + p.z * 0.17) * 0.4, b = Math.sin(t * 1.3 + p.z * 0.13);   // small waves
    p.y = this.level - r.water + 0.025 * k * a; this.q.setFromEuler(_e.set((r.pitch + 0.8 * k * a) * rad, this.head_, -this.helm * 0.2 * r.lift * Math.min(1, V / 8) + 0.014 * k * b, 'YXZ'));
    this.jet.position.copy(p); this.jet.quaternion.copy(this.q);
  }
  step(dt) {
    if (!this.ready) return; if (this.show && this.spot.water != null) this._parade(dt); if (this.show || this.paused) return super.step(dt);
    this.simT = (this.simT || 0) + dt; { const w = this.spot.water, h = this.terrain.heightAt(this.pos.x, this.pos.z, _lv), g = w == null || (_lv.z >= 15 && Math.abs(h - w) < 1.2) ? h : w; if (g != null) this.level += (g - this.level) * (1 - Math.exp(-dt / 0.25)); } const inp = this.inp = this._input(dt), n = Math.max(1, Math.ceil(dt / 0.02)); for (let i = 0; i < n; i++) this._drive(dt / n, inp);
    this.ground = this.level; this.agl = 0; this.gLoad = 1; this._sit(dt); this._anim(dt); this._camera(dt); this._hudUpdate();
  }
  _anim(dt) {
    this._jetShade(dt); const lake = !this.show || this.spot.water != null, V = lake ? Math.abs(this.spd || 0) : 0;
    this.ac.update({ dt: this.paused ? 0 : dt, yaw: lake ? this.helm : 0, thr: this.show ? (lake ? 0.6 : 0) : this.thr, V, camPos: this.camera.position, waterY: lake ? this.level : null }); this._sound(dt, V);
  }
  groundAt(x, z) { const h = super.groundAt(x, z), w = this.spot?.water; return w == null || h == null || h > w + 30 ? h : (this.terrain.heightAt(x, z, _lv), _lv.z >= 15 && h > w + 1.2 ? h : w); }   // the lake is level, whatever the coarse tiles say
  showcase(keep, low) {   // start screen: at speed on the lake, close by
    super.showcase(keep, low); if (this.spot.water == null) return; if (!keep) { this.zoom = this.zoomT = 0.62; this.look.pitch = this.look.pT = -0.06; }
    this.level = this.spot.water; this.spd = SHOWV; this.show.t = 0; this._sit(0);
  }
  _parade(dt) { const S = this.show; dt = Math.min(dt, 0.1); S.t += dt; this.simT = (this.simT || 0) + dt; this.spd = SHOWV; const w = S.t < 140 ? 0.042 * Math.cos(0.12 * S.t) : 0.05; this.helm = -w * 4; this.head_ += w * dt; this.pos.x -= Math.sin(this.head_) * SHOWV * dt; this.pos.z -= Math.cos(this.head_) * SHOWV * dt; this._sit(dt); }
  get head_() { return this._h ?? 0; } set head_(v) { this._h = v; }
  _hudUpdate() {
    const h = this.hud, set = (el, t) => { if (el.textContent !== t) el.textContent = t; }; if (!this._hud1) { this._hud1 = 1; h.alt.parentElement.style.display = 'none'; h.mach.style.display = 'none'; h.root.querySelector('.mh-help').innerHTML = '<b>W faster · S slower, then backwards</b> · A/D steer · X brake · V view · M sound · P pause · drag = look around, wheel = zoom, C = back behind the boat · K keys · Esc menu'; }
    set(h.spd, String(Math.round(Math.abs(this.spd) * 3.6))); set(h.thr, String(Math.round(this.thr * 100))); set(h.gear, this.spd < -0.1 ? 'BACKWARDS' : this.F.boat.ride(Math.abs(this.spd)).lift > 0.95 ? 'ON THE FOILS' : ''); set(h.warn, '');
  }
  enter(from) { super.enter(from); const b = this.touchEl?.querySelector('[data-k="g"]'); if (b) b.style.display = 'none'; }   // no landing gear on a boat
  _key(k) { if ('gtbn'.includes(k)) return; super._key(k); }
}
