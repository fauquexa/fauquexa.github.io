// A car on the streets of streets.js: cameras, keys and sound frame of plane.js, but four wheels on the same smooth surface the
// streets are drawn from; off the road it runs on the ground, slower and rougher. Steering, grip and engine from flight.car.
import * as THREE from 'three';
import { Plane } from './plane.js?v=c1227d';
const G = 9.81, clamp = THREE.MathUtils.clamp, _e = new THREE.Euler(), to = (a, b, r) => a + clamp(b - a, -r, r);
export class Car extends Plane {
  _flight() {
    const f = this._f0 = this.ac.flight; this.F = { ...f, prop: null }; this._s0 = this.ac.sound; this.soar = false; this.car = true;
    return (this.AC = { m: f.use, inc: 0, wheels: 0, low: 0.6, eye: this.ac.eye || [-0.36, 1.15, 0.1], size: f.length, camera: 0.42, wing: 0.9, vStall: 0.1, vCruise: 25, aStall: 9, dCL: 0, gMax: 3, gMin: -1, brakeG: 0 });
  }
  respawn(st) { super.respawn(st); st ||= this.home; _e.setFromQuaternion(this.q, 'YXZ'); this.hd = _e.y; this.steer = 0; this.spd = st?.v || 0; this.slip = 0; this.thr = 0; this.vy = 0; this.air = 0; this.att = [0, 0]; this.yawR = 0; const s = !this.show && window.streets?.lane(this.pos.x, this.pos.z, _e.y); if (s) { this.pos.set(s.x, s.y, s.z); this.hd = s.yaw; } const g = this.groundAt(this.pos.x, this.pos.z); if (g != null && !this.show) this.pos.y = g; }
  groundAt(x, z) { const s = window.streets?.height(x, z, this.pos.y), g = super.groundAt(x, z); this.onRoad = s != null; return s != null && (g == null || s > g - 0.4) ? s : g; }
  _input(dt) {
    const K = this.keys, has = (...a) => a.some((k) => K.has(k)), t = this.touch?.on ? this.touch : null;
    const up = has('w', 'arrowup', 'shift', 'r') || (t && t.y < -0.3), down = has('s', 'arrowdown', 'control', 'f') || (t && t.y > 0.3); this.hand = has('x', ' ') ? 1 : 0;
    this.thr = to(this.thr, up ? 1 : 0, (up ? 2.5 : 5) * dt); this.pedal = to(this.pedal || 0, down ? 1 : 0, 5 * dt); this.brake = (down && this.spd > 0.5) || this.hand ? 1 : 0;
    return { pitch: 0, roll: clamp((has('d', 'arrowright', 'e') ? 1 : 0) - (has('a', 'arrowleft', 'q') ? 1 : 0) + (t ? t.x : 0), -1, 1), yaw: 0 };
  }
  _drive(dt, inp) {
    const C = this.F.car, V = Math.abs(this.spd), m = this.F.use, road = this.onRoad, mu = road ? C.grip : C.grip * 0.62, st = 0.6 / (1 + (V / 13) ** 1.6) + 0.015;
    this.steer = to(this.steer, inp.roll * st, (0.9 + 2.2 * (inp.roll ? 0 : 1)) * st * 2.2 * dt);
    if (!this.air) {
      const pull = this.thr * Math.min(mu * G * 0.75, C.power * 0.85 / m / Math.max(V, 3)), drag = C.drag * V * V + 0.13 + (road ? 0 : 0.5 + 0.05 * V), hill = -G * Math.sin(this.att[0]), back = this.pedal && this.spd <= 0.5 && !this.thr;
      let a = (this.spd < -0.3 && this.thr ? mu * G * 0.8 : pull) + hill; if (back) a -= this.spd > -7 ? 3 * this.pedal : 0; this.spd += a * dt;
      const stop = (drag + (this.pedal && !back ? this.pedal * mu * G * 0.95 : 0) + (this.hand ? mu * G * 0.55 : 0) + (!this.thr && !this.pedal ? 0.5 + (V < 1 ? 3 : 0) : 0)) * dt; this.spd = Math.abs(this.spd) <= stop && !this.thr && !back ? 0 : this.spd - Math.sign(this.spd) * Math.min(stop, Math.abs(this.spd));
      // cornering: the wheels ask for a turn, the grip limits it; beyond that the car slides outwards
      const ask = -this.spd * Math.tan(this.steer) / C.base, max = mu * G / Math.max(V, 1), w = clamp(ask, -max, max), over = Math.min(1, Math.abs(ask) / max); this.yawR += (w * (this.hand && V > 6 ? 1.35 : 1) - this.yawR) * (1 - Math.exp(-dt / 0.09));
      this.slip += (this.yawR * V * (this.hand ? 0.28 : 0.018 + 0.05 * Math.max(0, over - 0.85) / 0.15) - this.slip) * (1 - Math.exp(-dt / (this.hand ? 0.35 : 0.18))); this.hd += this.yawR * dt; this.lat = w * this.spd;
    }
    const s = Math.sin(this.hd), c = Math.cos(this.hd), vx = -s * this.spd + c * this.slip, vz = -c * this.spd - s * this.slip; let x = this.pos.x + vx * dt, z = this.pos.z + vz * dt;
    const g0 = this.groundAt(x, z); if (g0 != null && !this.air && g0 - this.pos.y > 0.35 + 1.1 * Math.hypot(vx, vz) * dt) { this.bump = Math.min(1, V / 10); this.spd *= -0.25; this.slip = 0; x = this.pos.x; z = this.pos.z; }   // a wall or a step
    this.pos.x = x; this.pos.z = z; this._wheels(dt, s, c); this.vel.set(vx, this.vy, vz);
  }
  _wheels(dt, s, c) {   // the four contact points give height and attitude
    const C = this.F.car, a = C.base / 2, b = C.track / 2, H = [[a, -b], [a, b], [-a, -b], [-a, b]].map(([f, r]) => this.groundAt(this.pos.x - s * f + c * r, this.pos.z - c * f - s * r) ?? this.pos.y), g = (H[0] + H[1] + H[2] + H[3]) / 4; this.groundAt(this.pos.x, this.pos.z);
    this.vy -= G * dt; let y = this.pos.y + this.vy * dt; const rise = (g - this.pos.y) / Math.max(dt, 1e-3);
    if (y <= g + 0.02) { if (this.air > 0.25) this.bump = Math.min(1, -this.vy / 6); y = this.pos.y + (g - this.pos.y) * (1 - Math.exp(-dt / 0.03)); this.vy = clamp(rise, -12, 12); this.air = 0; } else this.air += dt;
    if (y < g - 0.05) y = g - 0.05; this.pos.y = y; this.ground = g; if (this.air < 0.12) { const k = 1 - Math.exp(-dt / 0.05), p = Math.atan((H[0] + H[1] - H[2] - H[3]) / 2 / C.base), r = Math.atan((H[0] + H[2] - H[1] - H[3]) / 2 / C.track); this.att[0] += (p - this.att[0]) * k; this.att[1] += (r - this.att[1]) * k; }
  }
  step(dt) {
    if (!this.ready) return; if (this.show || this.paused) return super.step(dt); dt = Math.min(dt, 0.1); this.simT = (this.simT || 0) + dt; const inp = this.inp = this._input(dt), n = Math.max(1, Math.ceil(dt / 0.012)); for (let i = 0; i < n; i++) this._drive(dt / n, inp);
    const V = Math.abs(this.spd), a = ((this.spd - (this._ps ?? this.spd)) / dt) || 0; this._ps = this.spd; this.sq = (this.sq || 0) + (clamp(a * 0.0045, -0.05, 0.035) - (this.sq || 0)) * (1 - Math.exp(-dt / 0.18)); this.rl = (this.rl || 0) + (clamp((this.lat || 0) * 0.006, -0.06, 0.06) - (this.rl || 0)) * (1 - Math.exp(-dt / 0.16));
    this.q.setFromEuler(_e.set(this.att[0], this.hd, this.att[1], 'YXZ')); this.jet.position.copy(this.pos); this.jet.quaternion.copy(this.q); this.agl = Math.max(0, this.pos.y - this.ground); this.gLoad = 1; this.wow = this.air ? 0 : 1; this.dist = (this.dist || 0) + this.spd * dt;
    // gears only for the sound and the display
    const top = this.F.car.gears; let k = 0; while (k < top.length - 1 && V > top[k] * 0.86) k++; this.gearN = this.spd < -0.3 ? 'R' : V < 0.3 ? 'N' : String(k + 1); this.rev = clamp(0.14 + 0.86 * V / top[k], 0.14, 1);
    this.extra = { steer: this.steer, roll: this.spd, squat: this.sq, lean: this.rl, rev: this.rev, dist: this.dist, slide: Math.abs(this.slip), road: this.onRoad }; this._anim(dt); this._camera(dt); this._hudUpdate();
  }
  _hudUpdate() {
    const h = this.hud, set = (el, t) => { if (el.textContent !== t) el.textContent = t; }; if (!this._hud1) { this._hud1 = 1; h.alt.parentElement.style.display = 'none'; h.mach.style.display = 'none'; h.root.querySelector('.mh-help').innerHTML = '<b>W go · S brake, then backwards</b> · A/D steer · X or space hand brake · V view · N paint · M sound · P pause · drag = look around, wheel = zoom, C = back behind the car · K keys · Esc menu'; }
    set(h.spd, String(Math.round(Math.abs(this.spd) * 3.6))); set(h.thr, String(Math.round(this.thr * 100))); set(h.gear, 'GEAR ' + this.gearN); set(h.warn, '');
  }
  enter(from) { super.enter(from); const b = this.touchEl?.querySelector('[data-k="g"]'); if (b) b.style.display = 'none'; }
  _key(k) { if ('gtb'.includes(k)) return; super._key(k); }
}
