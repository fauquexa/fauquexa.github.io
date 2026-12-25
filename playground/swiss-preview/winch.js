// Winch launches for gliders: the winch at the far end of the strip, the cable, the helpers at the wing tip and the climb.
// Fields with regular winch launches as listed by the Swiss accident investigation board, report 2380 (sust.admin.ch).
import * as THREE from 'three';

export const WINCH = new Set(['LSZS', 'LSPM', 'LSZM', 'LSPA', 'LSPO', 'LSZI', 'LSPH']);
const rad = Math.PI / 180, clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep, _e = new THREE.Euler(), _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _S = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _S2 = new THREE.Vector3();

/** where the winch stands: at the far end, just beside the strip */
export const winchAt = (f) => f.at(f.L - 12, f.hw + 4, 0);

/** the winch: two cable drums, engine and cab on a lorry; x = front, the cable leaves at the back */
export function winchGeo(Acc, rgb) {
  const A = new Acc(), Y = rgb(0xd9a521), D = rgb(0x26282a), S = rgb(0x8d9194), T = rgb(0x17181a), G = rgb(0x1c2630), W = rgb(0xe6e4dc), K = rgb(0x6f6a5e);
  const cyl = (x, y, z0, z1, r, col, cap = col, n = 14) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, P = (t, z) => [x + Math.cos(t) * r, y + Math.sin(t) * r, z]; A.quad(P(a, z0), P(b, z0), P(b, z1), P(a, z1), col); A.tri([x, y, z0], P(b, z0), P(a, z0), cap); A.tri([x, y, z1], P(a, z1), P(b, z1), cap); } };
  for (const x of [2.5, -1.7, -2.75]) for (const s of [-1, 1]) { cyl(x, 0.5, s * 0.98 - 0.15, s * 0.98 + 0.15, 0.5, T); cyl(x, 0.5, s * 1.14 - 0.01, s * 1.14 + 0.01, 0.24, S); }
  A.box(-3.6, 3.5, 0.62, 0.9, -0.95, 0.95, D); A.box(-3.6, 1.7, 0.9, 1.0, -1.15, 1.15, K);                          // chassis and platform
  A.box(1.85, 3.5, 0.75, 1.65, -1.12, 1.12, W); A.box(1.95, 3.35, 1.65, 2.45, -1.06, 1.06, G); A.box(1.85, 3.45, 2.45, 2.56, -1.12, 1.12, W); A.box(3.5, 3.56, 0.62, 0.86, -1.1, 1.1, D);
  for (const z of [-1.07, 1.07]) for (const x of [1.98, 2.72, 3.36]) A.box(x - 0.05, x + 0.05, 1.65, 2.45, z - 0.03, z + 0.03, W);   // cab posts
  for (const z of [-0.8, 0.8]) A.box(3.5, 3.53, 1.05, 1.25, z - 0.16, z + 0.16, rgb(0xfff4d8), 0, 0.4);
  A.box(0.25, 1.6, 1.0, 1.95, -0.85, 0.85, Y); for (let i = 0; i < 5; i++) A.box(0.4 + i * 0.22, 0.5 + i * 0.22, 1.25, 1.75, -0.87, 0.87, D); A.box(0.8, 0.92, 1.95, 2.5, 0.5, 0.62, S);   // engine with its louvres and exhaust
  for (const z of [-0.55, 0.55]) { cyl(-1.1, 1.72, z - 0.32, z + 0.32, 0.42, K); for (const k of [-0.36, 0.36]) cyl(-1.1, 1.72, z + k - 0.03, z + k + 0.03, 0.66, Y, Y, 18); }   // the two drums
  for (const z of [-1.05, 0, 1.05]) { A.box(-1.18, -1.02, 1.0, 1.8, z - 0.05, z + 0.05, D); A.box(-3.4, -3.28, 1.0, 2.35, z - 0.05, z + 0.05, Y); }
  A.box(-3.4, -3.28, 2.25, 2.37, -1.1, 1.1, Y); A.box(-3.4, -0.1, 2.33, 2.4, -1.1, -1.03, Y); A.box(-3.4, -0.1, 2.33, 2.4, 1.03, 1.1, Y); for (const z of [-1.05, 1.05]) A.box(-0.2, -0.08, 1.0, 2.4, z - 0.05, z + 0.05, Y);   // guard frame
  for (const z of [-0.55, 0.55]) { A.box(-3.62, -3.4, 1.0, 1.35, z - 0.2, z + 0.2, D); cyl(-3.6, 1.2, z - 0.14, z + 0.14, 0.11, S); }   // rollers that guide the cable
  A.box(2.55, 2.75, 2.56, 2.76, -0.1, 0.1, rgb(0xff8a1a), 0, 1);
  return A.geo();
}

const N = 28;
/** one launch: wait at the start, pull, climb, release; afterwards the cable falls and is wound in */
export class Launch {
  constructor(m, F) {
    this.m = m; this.F = F; this.af = window.__fields; this.state = 'wait'; this.t = 0; this.tc = 0; this.gam = 0; this.V = 0; this.bank = 0; this.thr = 0;
    const p = winchAt(F), back = F.dir; this.W = new THREE.Vector3(p.x - back.x * 3.6, this.af.lay(F, p.x, p.z, 0) + 1.2, p.z - back.z * 3.6);
    this.yaw = Math.atan2(-back.x, -back.z); this.end = new THREE.Vector3(); this.grp = new THREE.Group(); m.scene.add(this.grp);
    const g = this.geo = new THREE.BufferGeometry(), side = [], lat = [], idx = [], rx = -back.z, rz = back.x; for (let k = 0; k < 2; k++) for (let i = 0; i <= N; i++) { const o = (k * (N + 1) + i) * 2; side.push(...(k ? [0, 0] : [-1, 1])); lat.push(...(k ? [-rx, -rz, rx, rz] : [0, 0, 0, 0])); if (i < N) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }   // a band standing up and one lying flat: visible from every side
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 12), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1)); g.setAttribute('aLat', new THREE.Float32BufferAttribute(lat, 2)); g.setIndex(idx);
    const c = new THREE.Mesh(g, this.af.props.cable); c.frustumCulled = false; this.grp.add(c);
    // the helper who holds the wing tip and runs along, and the one who gives the signal
    const one = (geo, c) => { const o = new THREE.InstancedMesh(geo, this.af.props.solid, 1); o.setColorAt(0, new THREE.Color(c)); o.frustumCulled = false; this.grp.add(o); return o; }; this.crew = [one(this.af.props.helper, 0xe8d21f), one(this.af.props.signaller, 0xe05a1a)]; this.chute = one(this.af.props.chute, 0xffffff); this.open = 0.3;
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute([p.x + back.x * 2.6, this.W.y + 1.5, p.z + back.z * 2.6], 3)); this.lamp = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xff9a2e, size: 7, sizeAttenuation: false, transparent: true, depthWrite: false })); this.grp.add(this.lamp);   // its orange lamp: shows from the start where the winch is
    this.run = 0; this.from = m.pos.clone(); this._crew(); this._line();
  }
  _crew() {
    const f = this.F.dir, r = { x: -f.z, z: f.x }, tip = (this.m.F?.span || 15) / 2 + 0.72, yaw = -Math.atan2(f.z, f.x);
    [[-tip, 0.15 + this.run, 0], [tip + 6, 9, 0]].forEach(([w, s, t], i) => { const x = this.from.x + r.x * w + f.x * s, z = this.from.z + r.z * w + f.z * s, y = this.m.groundAt(x, z) ?? this.from.y - 1; _M.compose(new THREE.Vector3(x, y + (i || !this.run || this.run > 5.9 ? 0 : Math.abs(Math.sin(this.run * 2.6)) * 0.07), z), _Q.setFromAxisAngle(UP, yaw + t), _S); this.crew[i].setMatrixAt(0, _M); this.crew[i].instanceMatrix.needsUpdate = true; });
  }
  /** the cable from its end to the winch: straight under load, on the grass while it is slack */
  _line() {
    const a = this.geo.attributes.position, E = this.end, W = this.W, m = this.m; if (this.state !== 'free') E.set(0, -0.35, -0.55).applyQuaternion(m.q).add(m.pos);
    const D = Math.hypot(E.x - W.x, E.z - W.z), slack = this.state === 'wait' ? 1 : this.state === 'free' ? 0.45 : Math.max(0, 1 - this.t / 0.7);
    for (let i = 0; i <= N; i++) { const k = i / N, x = E.x + (W.x - E.x) * k, z = E.z + (W.z - E.z) * k; let y = E.y + (W.y - E.y) * k; if (slack > 0) y -= slack * Math.sin(Math.PI * k) * Math.min(60, D * 0.18); const g = m.terrain.heightAt(x, z), t = this.af.height(x, z); if (g != null) y = Math.max(y, (t ?? g) + 0.05); for (const o of [i * 2, i * 2 + 1, (N + 1 + i) * 2, (N + 1 + i) * 2 + 1]) a.setXYZ(o, x, y, z); }
    { const free = this.state === 'free', k = free ? 0 : Math.min(0.5, 9 / Math.max(D, 18)), x = E.x + (W.x - E.x) * k, z = E.z + (W.z - E.z) * k, y = free ? E.y + 0.4 : a.getY(0) + (W.y - a.getY(0)) * k; this.open += ((free ? 1.5 : 0.3) - this.open) * 0.08;   // folded on the cable ahead of the glider, open once it is released
      _d.set(E.x - W.x, free ? 9e3 : E.y - W.y, E.z - W.z).normalize(); const g = m.terrain.heightAt(x, z); _M.compose(new THREE.Vector3(x, Math.max(y, (g ?? y) + 0.15), z), _Q.setFromUnitVectors(UP, _d), _S2.set(this.open, free ? 1.2 : 0.75, this.open)); this.chute.setMatrixAt(0, _M); this.chute.instanceMatrix.needsUpdate = true; }
    a.needsUpdate = true;
  }
  /** one step of the flight model; false: the aircraft flies (or stands) by itself */
  physics(dt, inp) {
    const m = this.m; if (this.state === 'free') return false;
    if (this.state === 'wait') { if (m.thr < 0.03) return false; this.state = 'pull'; this.V = 0; this.thr = m.thr; }
    this.t += dt; const W = this.W, D = Math.hypot(W.x - m.pos.x, W.z - m.pos.z), el = Math.atan2(m.pos.y - W.y, D);
    this.V += Math.min(8.5 * Math.min(1, 0.25 + this.t / 0.9), (29.5 - this.V) * 1.6) * dt;                        // 0 to 100 km/h in about four seconds
    if (this.V > 20.5) this.tc += dt;
    const want = this.tc ? clamp(44 * rad * smooth(this.tc, 0.2, 4.2) * (1 - smooth(el, 34 * rad, 69 * rad)) + inp.pitch * 7 * rad * Math.min(1, this.tc / 3), 0, 50 * rad) : 0;
    this.gam += clamp(want - this.gam, -13 * rad * dt, 13 * rad * dt); this.bank += (inp.roll * 14 * rad - this.bank) * Math.min(1, dt * 2);
    if (el < 40 * rad) { let d = Math.atan2(-(W.x - m.pos.x), -(W.z - m.pos.z)) - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += clamp(d, -5 * rad * dt, 5 * rad * dt); }
    this.yaw -= this.bank * 0.12 * dt; const c = Math.cos(this.gam) * this.V; m.vel.set(-Math.sin(this.yaw) * c, Math.sin(this.gam) * this.V, -Math.cos(this.yaw) * c); m.pos.addScaledVector(m.vel, dt);
    const g = m.groundAt(m.pos.x, m.pos.z), p0 = m.AC.pitch0 || 0; if (g != null) m.pos.y = Math.max(m.pos.y, g + m._wheelH(p0));
    m.q.setFromEuler(_e.set(this.gam + p0 + (3.5 * rad - p0) * smooth(this.V, 12, 26), this.yaw, -this.bank, 'YXZ'));
    m.alpha = 0.05; m.beta = m.stall = 0; m.gLoad = 1 + Math.sin(this.gam) * 0.9; m.mach = this.V / 335; m.gamT = null; m.rate.set(0, 0, 0); m.wind.set(0, 0, 0); if (this.gam > 0.03) m.wow = 0;
    const off = m.thr < this.thr - 0.02; this.thr = Math.max(this.thr, m.thr); if ((el > 67 * rad || D < 45 || (off && !m.wow)) && m.agl > 5) this.release(); else if (off && m.wow) { this.release(); }
    return true;
  }
  release() { this.state = 'free'; this.m.thr = 0; this.top = Math.round(this.m.agl); this.t = 0; }
  frame(dt) {
    this.age = (this.age || 0) + dt; this.lamp.visible = this.state !== 'free' && this.age % 1.1 < 0.6; const help = this.m.hud.root.querySelector('.mh-help'); if (help) help.style.display = this.state === 'free' ? '' : 'none';   // one thing to read at a time
    if (this.state === 'pull' && this.run < 6) { this.run = Math.min(6, this.run + Math.min(this.V, 5) * dt); this._crew(); }
    if (this.state === 'free') { this.t += dt; const E = this.end, W = this.W, dx = W.x - E.x, dz = W.z - E.z, D = Math.hypot(dx, dz), g = (this.m.terrain.heightAt(E.x, E.z) ?? W.y) + 0.1, v = Math.min(D, 26 * dt); if (D < 3 && E.y < W.y + 2) return this.dispose(); E.x += dx / (D || 1) * v; E.z += dz / (D || 1) * v; E.y = Math.max(g, E.y - 11 * dt); }
    this._line();
  }
  /** what the display says, null: nothing of its own */
  text(touch) {
    if (this.state === 'wait') return [touch ? 'Slide up on the right' : 'Press R', 'and the winch pulls you into the air'];
    if (this.state === 'pull') return ['On the winch', this.m.wow ? 'hold the wings level' : touch ? 'slider down lets go of the cable' : 'F lets go of the cable'];
    return this.t < 5 ? ['Cable released', `${this.top} m above the field. Now look for rising air`] : null;
  }
  dispose() { this.m.scene.remove(this.grp); this.geo.dispose(); for (const o of [...this.crew, this.chute]) o.dispose(); this.lamp.geometry.dispose(); this.lamp.material.dispose(); const help = this.m.hud.root.querySelector('.mh-help'); if (help) help.style.display = ''; if (this.m.tow === this) this.m.tow = null; }
}
