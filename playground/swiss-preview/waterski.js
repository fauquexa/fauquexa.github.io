// Floats and skis: landing, taxiing and taking off on lakes and on snow. plane.js asks here when the aircraft carries `surface`
// (metres [y, z] from the centre of gravity): { kind: 'float', bow, step, stern, halfTrack, draft, trim } or { kind: 'ski', main, tail, halfTrack }.
import * as THREE from 'three';
import { tileProbe } from './fields.js?v=c1227f';
import { AcMaterials } from './aircraft/acmat.js?v=c1227f';
import { BoatFx } from './aircraft/boatfx.js?v=c1227f';
import { U } from './shaders.js?v=c1227f';
const { smoothstep, clamp } = THREE.MathUtils, rad = Math.PI / 180, _e = new THREE.Euler(), _v = new THREE.Vector3(), _c = [0, 0, 0];
const depth = (p, G) => { const c = Math.cos(p), s = Math.sin(p); let h = -1e9; for (const [y, z] of G) h = Math.max(h, z * s - y * c); return h; };   // how far the lowest of these points lies under the centre of gravity at pitch p

/** what lies under a point: 'water', 'snow', 'land', or null while the fine map is not there yet */
export function groundKind(terrain, x, z) {
  let b = null; for (const arr of [terrain.drawn, terrain.hmCover || []]) for (const m of arr) { const n = m.userData.node; if (!n.qm || n.z < 13 || !n.maskCls && !n.hintPx) continue; const q = n.box; if (x < q.min.x || x > q.max.x || z < q.min.z || z > q.max.z) continue; if (!b || n.z > b.z) b = n; }
  if (!b) return null; const pr = tileProbe(b), k = pr.cover(x, z); if (k === 2) return 'water'; const y = terrain.heightAt(x, z) ?? 0; if (k === 1 || y < 2300) return 'land';
  const L = U.uSnowLine.value; if (y > L + 250) return 'snow'; if (!pr.photo(x, z, _c)) return y > L ? 'snow' : 'land'; const hi = Math.max(..._c), lo = Math.min(..._c); return hi > .16 && (hi - lo) / hi < .3 ? 'snow' : 'land';   // firn and glacier are bright and grey in the aerial photograph
}

export class Surface {
  constructor(plane) { this.p = plane; this.kind = null; this.t = 0; this.wet = 0; this.snow = 0; this.look = 0; this.heel = 0; }
  get S() { return this.p.ac.surface; }
  /** the ground class under the aircraft, a few times a second and always just before it touches */
  probe(dt) { const P = this.p; if ((this.look -= dt) <= 0) { this.look = P.agl < 40 ? .06 : .4; let k = groundKind(P.terrain, P.pos.x, P.pos.z);
    if (k === 'land' && this.S.kind === 'float') { const y = P.ground ?? 0; let n = 0; for (const [a, b] of [[14, 0], [-14, 0], [0, 14], [0, -14]]) { const h = P.terrain.heightAt(P.pos.x + a, P.pos.z + b); if (h != null && Math.abs(h - y) < .12 && groundKind(P.terrain, P.pos.x + a, P.pos.z + b) === 'water') n++; } if (n > 1) k = 'water'; }   // single wrong points of the map in the middle of a lake
    if (k) this.kind = k; else if (P.agl > 200) this.kind = null; } return this.kind; }
  get afloat() { return this.S?.kind === 'float' && this.kind === 'water'; }
  get onSnow() { return this.S?.kind === 'ski' && this.kind === 'snow'; }
  get vR() { return this.p.AC.vStall; }
  /** attitude and immersion at speed V: at rest deep and bow up, then over the hump, then planing on the step */
  ride(V) { const S = this.S, q = V / this.vR, plane = smoothstep(q, .38, .72); return { plane, pitch: ((S.trim ?? 4) + 4.5 * smoothstep(q, .1, .36) - 5 * plane) * rad, sink: S.draft * (1 - .8 * plane) }; }
  /** height of the origin above the surface when it carries the aircraft; null: ordinary wheels */
  height(p, V) {
    const S = this.S; if (!S) return null;
    if (S.kind === 'float') return depth(p, [S.bow, S.step, S.stern]) - (this.kind === 'water' ? this.ride(V).sink : 0);
    return this.kind === 'snow' ? depth(p, [S.main, S.tail]) : null;
  }
  /** touching down and sliding; undefined: ordinary wheels, false: a crash */
  touch(dt, g) {
    const S = this.S, P = this.p, float = S?.kind === 'float'; if (!S || (!float && this.kind !== 'snow')) return undefined;
    const e = _e.setFromQuaternion(P.q, 'YXZ'), p = e.x, r = e.z, V = Math.hypot(P.vel.x, P.vel.z), wet = this.kind === 'water';
    if (float && !wet && V > 6) return false;                                                       // floats on hard ground
    if (!P.wow && (P.vel.y < (wet ? -3.6 : -4.2) || Math.abs(r) > .3 || p < (wet ? -.06 : -.16))) return false;   // too hard, a wing low, or the bows dig in
    if (!wet && !float) { const gx = P.groundAt(P.pos.x + 6, P.pos.z), gz = P.groundAt(P.pos.x, P.pos.z + 6); if (V > 12 && gx != null && gz != null && Math.hypot(gx - g, gz - g) / 6 > .42) return false; }
    if (!P.wow) { P.bump = clamp(-P.vel.y / 3, .1, .7) * (wet ? .6 : 1); this.heel = r; } P.wow = 1; if (P.vel.y < 0) P.vel.y *= wet ? Math.exp(-dt * 9) : 0;
    let dec, pit, roll; const inp = P.inp, q = V / P.AC.vStall, lift = smoothstep(q, .85, 1.08);
    if (wet) {                                                                                       // resistance: rises to the hump, falls a little on the step
      const R = this.ride(V); dec = (.03 * V + 1.15 * smoothstep(q, .05, .34) * (1 - .45 * R.plane)) * (1 - .8 * lift) * (P.thr < .03 ? 2.1 : 1);
      const swell = (1 - R.plane) * .7 + R.plane * .35 * Math.min(1, V / 20); this.t += dt; pit = R.pitch + inp.pitch * 3.2 * rad * smoothstep(q, .3, .8) + swell * .55 * rad * Math.sin(this.t * 1.7) + R.plane * .22 * rad * Math.sin(this.t * 9.1); roll = swell * .5 * rad * Math.sin(this.t * 1.23 + 1) + inp.yaw * 1.5 * rad * Math.min(1, V / 8);
    } else { dec = float ? 5 : .45 + (P.thr < .02 ? .35 : 0); const rest = float ? .03 : Math.atan2(S.tail[0] - S.main[0], S.tail[1] - S.main[1]); pit = rest * (1 - smoothstep(q, .4, .75)) + inp.pitch * 4 * rad * smoothstep(q, .5, .9); roll = 0;
      const h1 = P.groundAt(P.pos.x - Math.sin(e.y) * 5, P.pos.z - Math.cos(e.y) * 5), h0 = P.groundAt(P.pos.x + Math.sin(e.y) * 5, P.pos.z + Math.cos(e.y) * 5); if (h1 != null && h0 != null) { const sl = clamp((h1 - h0) / 10, -.4, .4); pit += Math.atan(sl); const a = -9.81 * sl * dt; if (V > .6 || Math.abs(sl) > .09) { P.vel.x -= Math.sin(e.y) * a; P.vel.z -= Math.cos(e.y) * a; } } }   // glaciers are landed uphill and left downhill
    if (V > .75 * P.AC.vStall && p > pit && P.vel.y >= 0) pit = Math.min(p, pit + .12);              // it lifts off
    const V1 = Math.hypot(P.vel.x, P.vel.z), k = V1 > 1e-3 ? Math.max(0, V1 - dec * dt) / V1 : 0, v = k * V1, back = P.vel.x * Math.sin(e.y) + P.vel.z * Math.cos(e.y) > 0 ? -1 : 1;
    const yaw = e.y - inp.yaw * clamp(V / 3, wet && P.thr > .05 ? .25 : 0, 1) * clamp(.75 - V / 45, .1, .6) * dt, f = Math.min(1, dt * (wet ? 2.2 : 3)), pn = p + (pit - p) * (1 - Math.exp(-dt * (wet ? 2.6 : 5))), rn = r + (roll - r) * (1 - Math.exp(-dt * 4));
    P.q.setFromEuler(_e.set(pn, yaw, rn, 'YXZ')); P.vel.x += (-Math.sin(yaw) * v * back - P.vel.x) * f; P.vel.z += (-Math.cos(yaw) * v * back - P.vel.z) * f; P.rate.z = 0; if (V1 < .02) P.vel.x = P.vel.z = 0;
    const y = g + this.height(pn, V); P.pos.y = wet && P.vel.y <= .05 ? P.pos.y + (y - P.pos.y) * (1 - Math.exp(-dt * 12)) : Math.max(P.pos.y, y); if (P.pos.y < y - .25) P.pos.y = y - .25; return true;
  }
  /** what the model wants to know, and the water thrown up by the floats. V over the water, level: height of the surface */
  frame(dt, V, level, on) {
    const S = this.S, wet = on && this.afloat, snow = on && this.onSnow, k = 1 - Math.exp(-dt / .15); this.wet += ((wet ? 1 : 0) - this.wet) * k; this.snow += ((snow ? 1 : 0) - this.snow) * k;
    if (S && (wet || snow || this.fx)) this._spray(dt, V, level, wet, snow);
    return S ? { water: this.wet, waterY: level, snow: this.snow } : null;
  }
  _spray(dt, V, level, wet, snow) {
    const P = this.p, S = this.S, z = S.kind === 'float' ? S.step[1] : S.main[1] + .6, y = S.kind === 'float' ? S.step[0] : S.main[0], g = P.jet;
    if (this.fx && this.fx.kind !== S.kind) this.drop(); if (!this.fx) { const M = this.M ||= new AcMaterials({ ...U, uJetSh: P.shU }); this.fx = [-1, 1].map((s) => { const f = new BoatFx(M, { skis: [[-.34, 0, -.35], [.34, 0, -.35], [-.3, 0, .5], [.3, 0, .5]], prop: [0, 0, .7], beam: .8, size: clamp((S.draft || .5) / .5, 1, 2.2) }); f.root.position.set(s * S.halfTrack, y, z); g.add(f.root); return f; }); this.fx.kind = S.kind; }
    const run = wet || snow; if (run) this.lv = level; else level = this.lv ?? level;   // once in the air the foam stays at the height of the lake it left
    const lift = S.kind === 'float' ? this.ride(V).plane : 1; for (const f of this.fx) { f.root.updateWorldMatrix(true, false); _v.setFromMatrixPosition(f.root.matrixWorld); f.update(g, dt, { V, thr: 0, lift: .25 + .55 * lift, water: level - _v.y, wet: run, coast: true }); if (S.kind === 'ski') f.wake.visible = false; }
  }
  drop() { for (const f of this.fx || []) { f.root.removeFromParent(); f.dispose(); } this.fx = null; }
}
