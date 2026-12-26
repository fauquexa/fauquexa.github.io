// Helicopters: the cameras, keys and landings of plane.js with a rotor instead of a wing. Made to be easy with a keyboard: the lever
// asks for a climb rate (let go = height held), the stick for an attitude (let go = speed held, below walking pace a hover), and the
// rotor has to deliver it: thin air, weight and the lift gained with forward speed set the limit.
import * as THREE from 'three';
import { Plane } from './plane.js?v=c1227d';
const G = 9.81, clamp = THREE.MathUtils.clamp, sm = THREE.MathUtils.smoothstep, _e = new THREE.Euler(), _f = new THREE.Vector3(), _u = new THREE.Vector3();
const TILT = 0.42, BANK = 0.7, to = (a, b, r) => a + clamp(b - a, -r, r);

export class Heli extends Plane {
  _flight() {
    const f = this._f0 = this.ac.flight, o = this.AC, m = f.use || f.mass.max, vne = (f.limits?.vne || 80), size = Math.max(f.rotor.diameter, f.length || 0);
    this.F = { ...f }; this._s0 = this.ac.sound; this.soar = false; this.heli = true; this.rotor ??= 1;
    const P = { m, vne, S: 1, CLa: 1, aStall: 9, dCL: 0, CD0: 0, k: 0, vStall: 0.001, vCruise: f.speeds?.cruise || 65, gMax: 2, gMin: 0, brakeG: 0.35, inc: 0, size, camera: size / 15, wing: 1.5, low: 1,
      up: f.limits?.climb || 9, down: 16, lift: f.rotor.lift || 1.42, drag: G * Math.tan(TILT) / (vne * vne) };
    if (o?.eye) for (const k of ['wheels', 'low', 'eye', 'gnd', 'pitch0']) P[k] = o[k];
    return (this.AC = P);
  }
  respawn(st) {
    super.respawn(st); _e.setFromQuaternion(this.q, 'YXZ'); this.ap = this.ar = 0; this.hdg = _e.y; this.hold = this.wow ? 0 : this.vel.length(); this.thr = this.wow ? 0 : 0.5; this.rotor = this.wow ? 0.7 : 1; this.still = 0; this.coll = this.wow ? 0 : 0.5; this.tilt = null; this.bp = _e.x; this.br = 0; this.yr = 0; this.agl = this.wow ? this._wheelH(0) : 1000; this._thk?.(); this._tl = this.thr; this._kb = true;
  }
  launch() { super.launch(); this.thr = 0.5; }
  _input(dt) {
    const i = super._input(dt), K = this.keys, held = ['shift', 'r', '+', '=', 'control', 'f', '-'].some((k) => K.has(k));
    if (held) this._kb = true; else if (this.thr !== this._tl) this._kb = false;   // moved by the slider of a touch screen: it stays where it is put
    if (!held && this._kb) { if (!this.wow) this.thr = to(this.thr, 0.5, 1.6 * dt); else if (this.thr < 0.5) this.thr = 0; }   // the lever springs back: height held
    this._tl = this.thr;
    return i;
  }
  _physics(dt, inp) {
    const A = this.AC, v = this.vel, air = _u.copy(v).sub(this.wind), V = air.length(), rho = 1.225 * Math.exp(-Math.max(this.pos.y, 0) / 8500);
    const sy = Math.sin(this.hdg), cy = Math.cos(this.hdg), vf = -air.x * sy - air.z * cy, vr = air.x * cy - air.z * sy, s = sm(Math.abs(vf), 8, 26);   // forward and sideways through the air
    this.mach = V / (340 - 0.004 * Math.max(this.pos.y, 0)); this.alpha = this.beta = 0; this.stall = 0; this.buffet = 0;
    // rotor: idles on the ground, comes up to speed as soon as the lever is raised, stops when left standing
    const wants = this.thr > 0.02; this.still = this.wow && !wants ? this.still + dt : 0; this.rotor = to(this.rotor, !this.wow || wants ? 1 : this.still > 25 ? 0 : 0.7, (this.still > 25 ? 0.05 : 0.16) * dt);
    // lever -> climb rate
    const l = (this.thr - 0.5) * 2, dz = Math.sign(l) * Math.max(0, Math.abs(l) - 0.06) / 0.94; let vc = dz > 0 ? dz * A.up : dz * A.down;
    const h = this.agl - this._wheelH(0); if (vc < 0 && !this.wow) { const a = 0.6 * clamp(G * A.lift * Math.pow(rho / 1.225, 0.75) * 0.97 - G, 0.8, 5), z = Math.max(0, h); vc = Math.max(vc, -0.7 - z * 0.38, -0.7 - Math.sqrt(2 * a * z));   /* fast down, but never faster than the rotor can stop here: less in thin air */ if (this.gearT < 0.98 && h < 3) vc = Math.max(0, vc); }   // a soft arrival; never down on the belly while the wheels are still coming out
    if (!this.gear && h < 28 && V < 22 && !this.crash) this.gear = true;
    // stick -> attitude of the rotor disc
    let tp, tr;   // backwards only slowly
    if (inp.pitch) { tp = inp.pitch * TILT; if (tp > 0) tp *= clamp((vf + 12) / 10, 0, 1); this.hold = vf < 7 ? 0 : vf; } else tp = -Math.atan((clamp((this.hold - vf) * 0.55, -3.2, 3.2) + A.drag * vf * Math.abs(vf)) / G);
    tr = inp.roll ? inp.roll * (0.3 + (BANK - 0.3) * s) : -clamp(vr * 0.055, -0.3, 0.3) * (1 - s); if (this.wow) { tp *= 0.15; tr *= 0.15; }
    const k = 1 - Math.exp(-dt / 0.28); this.ap += (tp - this.ap) * k; this.ar += (tr - this.ar) * k;
    // lift: what the climb rate asks for, up to what the rotor gives here
    const up = Math.cos(this.ap) * Math.cos(this.ar), near = this.rotor ** 2, max = G * A.lift * Math.pow(rho / 1.225, 0.75) * (1 + 0.16 * s) * (1 + 0.1 * Math.exp(-Math.max(0, h) / 5)) * near;
    const want = this.wow && l <= 0.06 ? 0 : (G + clamp((vc - v.y) * 1.5, -5, 5)) / Math.max(0.5, up), T = clamp(want, 0, max); this.gLoad = this.wow ? 1 : T / G; this.coll += (clamp(T / (G * A.lift), 0, 1) - this.coll) * (1 - Math.exp(-dt / 0.15));
    const fw = T * -Math.sin(this.ap), rt = T * Math.cos(this.ap) * Math.sin(this.ar), df = -A.drag * vf * Math.abs(vf) - 0.02 * vf, dr = -vr * (0.06 + 0.9 * s) - 0.01 * vr * Math.abs(vr);
    v.x += ((fw + df) * -sy + (rt + dr) * cy) * dt; v.z += ((fw + df) * -cy - (rt + dr) * sy) * dt; v.y += (T * up - G - 0.03 * v.y * Math.abs(v.y) * 0.3) * dt;
    if (this.wow && v.y < 0) v.y = 0;
    // heading: pedals in the hover, turns flown with bank at speed, the tail keeps the nose into the wind of flight
    const yr = this.wow && T < G * 0.6 ? 0 : inp.yaw * (1.15 - 0.85 * s) + s * (G * Math.tan(this.ar) / Math.max(Math.abs(vf), 14) + vr / Math.max(V, 12) * 1.4);
    this.yr = (this.yr || 0) + (yr - (this.yr || 0)) * (1 - Math.exp(-dt / 0.2)); this.hdg -= this.yr * dt;
    // the body hangs under the disc: nearly level at cruising speed, and never quite still in the hover
    const t = this.simT || 0, w = this.wow ? 0 : 0.006 * (1 - s), G0 = this.tilt || [0, 0]; if (!this.wow) this.tilt = null;
    const lp = this.wow && l <= 0.06 ? G0[0] + (A.pitch0 || 0) : this.ap * (1 - 0.55 * s) + w * Math.sin(t * 0.9), lr = this.wow && l <= 0.06 ? G0[1] : -this.ar + w * Math.sin(t * 0.63 + 1), b = 1 - Math.exp(-dt / 0.12);
    this.bp = (this.bp ?? lp) + (lp - (this.bp ?? lp)) * b; this.br = (this.br ?? lr) + (lr - (this.br ?? lr)) * b; this.rate.set(0, 0, 0);
    this.q.setFromEuler(_e.set(this.bp, this.hdg, this.br, 'YXZ')); this.pos.addScaledVector(v, dt);
    this.extra = { rotor: this.rotor, coll: this.coll, pitch: clamp(this.ap / TILT, -1, 1), roll: clamp(this.ar / BANK, -1, 1), yaw: inp.yaw };
  }
  _touch(dt, g) {
    const v = this.vel, V = Math.hypot(v.x, v.z), wh = this._wheelH(this.bp || 0); if (!this.wow && (v.y < -4.5 || V > 25 || Math.abs(this.br || 0) > 0.4)) return false;
    if (this.gearT < 0.98) { if (V > 6) return false; this.pos.y = Math.max(this.pos.y, g + wh); v.y = Math.max(0, v.y); return true; }
    const d = 3, at = (a, b) => this.groundAt(this.pos.x + a, this.pos.z + b) ?? g, gx = (at(d, 0) - at(-d, 0)) / (2 * d), gz = (at(0, d) - at(0, -d)) / (2 * d), sy = Math.sin(this.hdg), cy = Math.cos(this.hdg);
    this.pos.y = Math.max(this.pos.y, g + wh); if (Math.hypot(gx, gz) > 0.3) { v.y = Math.max(0, v.y); v.multiplyScalar(Math.exp(-dt * 2)); return true; }   // too steep to stand on: it can only hover with a wheel on the slope
    if (!this.wow) { this.bump = clamp(-v.y / 3, 0.1, 1); this.hold = 0; } this.wow = 1; v.y = Math.max(0, v.y);
    this.tilt = [Math.atan(-gx * sy - gz * cy), Math.atan(gx * cy - gz * sy)]; const k = V > 1e-3 ? Math.max(0, V - (0.4 + G * 0.35 * (this.thr < 0.02 || this.brake ? 1 : 0)) * dt) / V : 0; v.x *= k; v.z *= k; return true;
  }
  _hudUpdate() {
    const t = this.thr, gt = this.gearT; this.thr = this.coll || 0; this.gearT = 1; super._hudUpdate(); this.thr = t; this.gearT = gt;
    if (!this._help) { this._help = 1; const e = this.hud.root.querySelector('.mh-help'); if (e) e.innerHTML = ('<b>R climb · F descend</b> (hold; let go = keeps its height) · W/S forward and back · A/D sideways, at speed turns · Q/E turn on the spot · G wheels · V view · N paint · M sound · P pause · drag = look around, wheel = zoom, C = back behind the helicopter').replace(this.gearFix ? ' · G wheels' : '', '').replace((this.entry?.variants?.length || 2) < 2 ? ' · N paint' : '', ''); }
  }
}
