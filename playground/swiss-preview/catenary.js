// Overhead lines: masts with their arms, contact wire and carrier wire along every railway near the camera, 15 kV as nearly all of
// Switzerland has it. Placed along the same lines the trains run on (traffic.js), so a pantograph always touches the wire.
import * as THREE from 'three';
import { U as SU, CURV_VERT, ATMOS, SHADOW, RELIEF } from './shaders.js?v=c1226y';
import { solid, Acc } from './airprops.js?v=c1226y';
import { near, HIT } from './roadline.js?v=c1226y';
const REACH = 900, SPAN = 50, WIRE = 5.45, CARRY = 6.75, MOST = 900, BITS = 4, C = (h) => new THREE.Color(h).toArray(), GALV = C(0x7d8385), GREEN = C(0x5d6664), BROWN = C(0x4a2c20);

function mast(off) {   // x along the track, z = 0 the mast, the track at -off
  const A = new Acc(); for (const z of [-.11, .1]) A.box(-.1, .1, -2.2, 7.7, z, z + .012, GALV); A.box(-.008, .008, -2.2, 7.7, -.1, .1, GREEN);   // rolled H section
  A.box(-.3, .3, -2.4, .18, -.3, .3, C(0x8e8d88));
  const rod = (y0, z0, y1, z1, t, c) => { const n = Math.hypot(y1 - y0, z1 - z0), py = (z1 - z0) / n * t, pz = -(y1 - y0) / n * t; A.quad([-t, y0, z0], [-t, y1, z1], [t, y1, z1], [t, y0, z0], c); A.quad([0, y0 - py, z0 - pz], [0, y1 - py, z1 - pz], [0, y1 + py, z1 + pz], [0, y0 + py, z0 + pz], c); };
  rod(5.55, -.15, 6.85, -off, .03, GALV); rod(7.2, -.15, 6.85, -off, .02, GALV); rod(5.75, -.55, 5.75, -off - .5, .02, GALV); rod(5.72, -off - .5, 5.47, -off + .1, .014, GALV); rod(5.55, -.15, 5.78, -.55, .06, BROWN); rod(7.2, -.15, 7.1, -.6, .06, BROWN);
  return A.geo();
}
function wires() {   // never thinner than a pixel, but then only as strong as the thin wire would be
  return new THREE.ShaderMaterial({ uniforms: { ...SU }, side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: /* glsl */`
${CURV_VERT}
attribute float aSide; uniform float uPxK; varying vec3 vW; varying float vA;
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); float d = length(wp.xyz - uCamPos), h = max(0.011, 0.5 * uPxK * d); wp.y += aSide * h; vA = clamp(1.6 * 0.011 / h, 0.16, 0.95) * (1.0 - smoothstep(500.0, 850.0, d)); vW = wp.xyz; gl_Position = projectionMatrix * eyeOf(curved(wp)); }`, fragmentShader: /* glsl */`
uniform vec3 uCamPos; varying vec3 vW; varying float vA;
${ATMOS}
${SHADOW}
${RELIEF}
void main() { gl_FragColor = vec4(aerial(vec3(0.045, 0.04, 0.036) * reliefLight(vec3(0.0, 1.0, 0.0), 1.0, 1.0) * PHOTO_GAIN, vW, uCamPos), vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
}

export class Catenary {
  constructor(scene, traffic) {
    this.traffic = traffic; this.group = new THREE.Group(); this.group.name = 'catenary'; scene.add(this.group); this.at = null; this.job = null; this.t = 0; this.stats = { masts: 0, ms: 0 };
    this.masts = new THREE.InstancedMesh(mast(2.75), solid(), MOST); this.masts.frustumCulled = false; this.masts.count = 0; this.group.add(this.masts); this.wire = new THREE.Mesh(new THREE.BufferGeometry(), wires()); this.wire.frustumCulled = false; this.wire.visible = false; this.wire.renderOrder = 3; this.group.add(this.wire);
  }
  setVisible(v) { this.group.visible = v; }
  *_make(c, lines, nets) {
    const m = [], P = [], S = [], I = [], a = [], b = [], ox = Math.round(c.x), oz = Math.round(c.z), up = Math.max(0, c.y - (this.traffic.gy ?? c.y)); if (up > 700) return { m, P, S, I, ox, oz };
    const ribbon = (x0, y0, z0, x1, y1, z1) => { const n = P.length / 3; P.push(x0 - ox, y0, z0 - oz, x0 - ox, y0, z0 - oz, x1 - ox, y1, z1 - oz, x1 - ox, y1, z1 - oz); S.push(-1, 1, -1, 1); I.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); };
    for (const l of lines) {
      const N = Math.max(1, Math.round(l.L / SPAN)), step = l.L / N;
      for (let i = 0; i < N; i++) {
        const s = i * step; l.at(s, a); if (Math.hypot(a[0] - c.x, a[2] - c.z) > REACH) { const far = Math.hypot(a[0] - c.x, a[2] - c.z) - REACH; if (far > step * 2) i += Math.floor(far / step) - 1; continue; }
        const f = a[3] & 1; l.at(Math.min(l.L, s + 1), b); let ux = b[0] - a[0], uz = b[2] - a[2]; const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n; const rx = -uz, rz = ux;
        if (!f) for (const side of l.one ? [1, -1] : [1]) {   // two tracks: a mast on either side; one: right, or left where something stands in the way
          for (const sd of l.one ? [side] : [1, -1]) {
            const o = sd * ((l.one ? a[5] : 0) + 2.75), x = a[0] + rx * o, z = a[2] + rz * o, k = near(nets, x, z); let free = true; for (let q = 0; q < k && free; q++) if (!(HIT[q].f & 1) && HIT[q].d < (HIT[q].kind > 7 ? 1.7 : HIT[q].hw + .3) && Math.abs(HIT[q].y - a[1]) < 5) free = false;
            if (free) { m.push([x, a[1], z, ux * sd, uz * sd]); break; }
          }
        }
        const y0 = a[1]; let px = a[0], py = y0, pz = a[2], pr = a[5], prx = rx, prz = rz, pf = f; const hang = 1.15;
        for (let j = 1; j <= BITS; j++) {
          const t = j / BITS, p = (j - 1) / BITS; l.at(Math.min(l.L, s + step * t), b); const f1 = b[3] & 1, d = Math.hypot(b[0] - px, b[2] - pz) || 1, qx = -(b[2] - pz) / d, qz = (b[0] - px) / d;
          if (!pf && !f1) for (const w of l.one ? [1, -1] : [0]) {
            const x0 = px + prx * pr * w, z0 = pz + prz * pr * w, x1 = b[0] + qx * b[5] * w, z1 = b[2] + qz * b[5] * w, h0 = CARRY - 4 * hang * p * (1 - p) * .9, h1 = CARRY - 4 * hang * t * (1 - t) * .9;
            ribbon(x0, py + WIRE, z0, x1, b[1] + WIRE, z1); ribbon(x0, py + h0, z0, x1, b[1] + h1, z1);
          }
          px = b[0]; py = b[1]; pz = b[2]; pr = b[5]; prx = qx; prz = qz; pf = f1;
        }
        if (m.length >= MOST) return { m, P, S, I, ox, oz }; yield;
      }
    }
    return { m, P, S, I, ox, oz };
  }
  _show({ m, P, S, I, ox, oz }) {
    const A = this.masts.instanceMatrix.array; m.slice(0, MOST).forEach(([x, y, z, ux, uz], i) => { const o = i * 16; A[o] = ux; A[o + 1] = 0; A[o + 2] = uz; A[o + 3] = 0; A[o + 4] = 0; A[o + 5] = 1; A[o + 6] = 0; A[o + 7] = 0; A[o + 8] = -uz; A[o + 9] = 0; A[o + 10] = ux; A[o + 11] = 0; A[o + 12] = x; A[o + 13] = y; A[o + 14] = z; A[o + 15] = 1; });
    this.masts.count = Math.min(m.length, MOST); this.masts.visible = m.length > 0; this.masts.instanceMatrix.needsUpdate = true; this.stats.masts = m.length;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); this.wire.geometry.dispose(); this.wire.geometry = g; this.wire.position.set(ox, 0, oz); this.wire.visible = I.length > 0;
  }
  update(camera) {
    const T = this.traffic, c = camera.position; if (!T?.near || !this.group.visible) return; const now = performance.now();
    if (!this.job && now - this.t > 700) {   // built anew when one has moved on or when more ground is known
      const L = T.near.filter((l) => (l.kind === 8 || l.kind === 9) && l.dy && l.d < REACH), key = L.reduce((s, l) => s + l.id % 9973 + (l.ver || 0) * 131, L.length); this.t = now;
      if (!this.at || Math.hypot(c.x - this.at.x, c.y - this.at.y, c.z - this.at.z) > 150 || key !== this.key) { this.key = key; this.at = { x: c.x, y: c.y, z: c.z }; this.job = this._make({ ...this.at }, L, [...T.cells.values()]); }
    }
    if (this.job) { let r; do r = this.job.next(); while (!r.done && performance.now() - now < .4); if (r.done) { this.job = null; if (r.value) this._show(r.value); } }
  }
}
